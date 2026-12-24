use anyhow::{anyhow, Context, Result};
use chrono::Utc;
use hmac::{Hmac, Mac};
use reqwest::header::{HeaderMap, HeaderValue, CACHE_CONTROL, CONTENT_TYPE, HOST};
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;
use std::time::Duration;

type HmacSha256 = Hmac<Sha256>;

/// Minimal, zero-bloat AWS SigV4 client tailored for Cloudflare R2 (path-style S3 API).
#[derive(Clone)]
pub struct R2Client {
    client: reqwest::Client,
    endpoint: String, // e.g. https://<account>.r2.cloudflarestorage.com
    host: String,
    bucket: String,
    access_key: String,
    secret_key: String,
}

impl R2Client {
    pub fn new(endpoint: &str, bucket: &str, access_key: &str, secret_key: &str) -> Result<Self> {
        let ep = endpoint.trim_end_matches('/').to_string();
        let host = ep
            .strip_prefix("https://")
            .or_else(|| ep.strip_prefix("http://"))
            .unwrap_or(&ep)
            .split('/')
            .next()
            .unwrap_or(&ep)
            .to_string();

        let client = reqwest::Client::builder()
            .user_agent("skyhook-publish/0.1")
            .connect_timeout(Duration::from_secs(15))
            .timeout(Duration::from_secs(180))
            .pool_max_idle_per_host(32)
            .build()?;

        Ok(Self {
            client,
            endpoint: ep,
            host,
            bucket: bucket.to_string(),
            access_key: access_key.to_string(),
            secret_key: secret_key.to_string(),
        })
    }

    fn hmac_sha256(key: &[u8], data: &[u8]) -> Vec<u8> {
        let mut mac = HmacSha256::new_from_slice(key).expect("HMAC key");
        mac.update(data);
        mac.finalize().into_bytes().to_vec()
    }

    fn sha256_hex(data: &[u8]) -> String {
        let mut h = Sha256::new();
        h.update(data);
        hex::encode(h.finalize())
    }

    fn uri_encode(input: &str, encode_slash: bool) -> String {
        let mut out = String::with_capacity(input.len());
        for b in input.bytes() {
            let unreserved = b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~');
            if unreserved || (!encode_slash && b == b'/') {
                out.push(b as char);
            } else {
                out.push_str(&format!("%{:02X}", b));
            }
        }
        out
    }

    fn sign_headers(
        &self,
        method: &str,
        canonical_uri: &str,
        query: &BTreeMap<String, String>,
        payload_hash: &str,
        extra_headers: &[(&str, &str)],
    ) -> Result<HeaderMap> {
        let now = Utc::now();
        let amz_date = now.format("%Y%m%dT%H%M%SZ").to_string();
        let date_stamp = now.format("%Y%m%d").to_string();
        let region = "auto";
        let service = "s3";

        let canonical_query = query
            .iter()
            .map(|(k, v)| {
                format!(
                    "{}={}",
                    Self::uri_encode(k, true),
                    Self::uri_encode(v, true)
                )
            })
            .collect::<Vec<_>>()
            .join("&");

        let mut hdr_map: BTreeMap<String, String> = BTreeMap::new();
        hdr_map.insert("host".into(), self.host.clone());
        hdr_map.insert("x-amz-content-sha256".into(), payload_hash.to_string());
        hdr_map.insert("x-amz-date".into(), amz_date.clone());
        for (k, v) in extra_headers {
            hdr_map.insert(k.to_ascii_lowercase(), v.trim().to_string());
        }

        let canonical_headers: String = hdr_map
            .iter()
            .map(|(k, v)| format!("{}:{}\n", k, v))
            .collect();
        let signed_headers: String = hdr_map
            .keys()
            .cloned()
            .collect::<Vec<_>>()
            .join(";");

        let canonical_request = format!(
            "{}\n{}\n{}\n{}\n{}\n{}",
            method,
            canonical_uri,
            canonical_query,
            canonical_headers,
            signed_headers,
            payload_hash
        );

        let credential_scope = format!("{}/{}/{}/aws4_request", date_stamp, region, service);
        let string_to_sign = format!(
            "AWS4-HMAC-SHA256\n{}\n{}\n{}",
            amz_date,
            credential_scope,
            Self::sha256_hex(canonical_request.as_bytes())
        );

        let k_date = Self::hmac_sha256(
            format!("AWS4{}", self.secret_key).as_bytes(),
            date_stamp.as_bytes(),
        );
        let k_region = Self::hmac_sha256(&k_date, region.as_bytes());
        let k_service = Self::hmac_sha256(&k_region, service.as_bytes());
        let k_signing = Self::hmac_sha256(&k_service, b"aws4_request");
        let signature = hex::encode(Self::hmac_sha256(&k_signing, string_to_sign.as_bytes()));

        let authorization = format!(
            "AWS4-HMAC-SHA256 Credential={}/{}, SignedHeaders={}, Signature={}",
            self.access_key, credential_scope, signed_headers, signature
        );

        let mut headers = HeaderMap::new();
        headers.insert(HOST, HeaderValue::from_str(&self.host)?);
        headers.insert("x-amz-date", HeaderValue::from_str(&amz_date)?);
        headers.insert("x-amz-content-sha256", HeaderValue::from_str(payload_hash)?);
        headers.insert("authorization", HeaderValue::from_str(&authorization)?);
        for (k, v) in extra_headers {
            let name = reqwest::header::HeaderName::from_bytes(k.as_bytes())?;
            headers.insert(name, HeaderValue::from_str(v)?);
        }
        Ok(headers)
    }

    fn object_uri(&self, key: &str) -> String {
        let clean = key.trim_start_matches('/');
        format!("/{}/{}", self.bucket, Self::uri_encode(clean, false))
    }

    pub async fn get_object(&self, key: &str) -> Result<Option<Vec<u8>>> {
        let uri = self.object_uri(key);
        let empty_hash = Self::sha256_hex(&[]);
        let query = BTreeMap::new();
        let headers = self.sign_headers("GET", &uri, &query, &empty_hash, &[])?;
        let url = format!("{}{}", self.endpoint, uri);

        let resp = self
            .client
            .get(&url)
            .headers(headers)
            .send()
            .await
            .with_context(|| format!("GET {}", key))?;

        if resp.status().as_u16() == 404 {
            return Ok(None);
        }
        if !resp.status().is_success() {
            let status = resp.status();
            let body = resp.text().await.unwrap_or_default();
            anyhow::bail!("R2 GET {} failed ({}): {}", key, status, body);
        }
        Ok(Some(resp.bytes().await?.to_vec()))
    }

    pub async fn put_object(
        &self,
        key: &str,
        body: Vec<u8>,
        content_type: &str,
        cache_control: &str,
    ) -> Result<()> {
        let uri = self.object_uri(key);
        let payload_hash = Self::sha256_hex(&body);
        let query = BTreeMap::new();
        let extra = [
            ("cache-control", cache_control),
            ("content-type", content_type),
        ];

        let mut last_err = anyhow!("put failed");
        for attempt in 0..4 {
            let headers = self.sign_headers("PUT", &uri, &query, &payload_hash, &extra)?;
            let url = format!("{}{}", self.endpoint, uri);
            match self
                .client
                .put(&url)
                .headers(headers)
                .header(CONTENT_TYPE, content_type)
                .header(CACHE_CONTROL, cache_control)
                .body(body.clone())
                .send()
                .await
            {
                Ok(resp) if resp.status().is_success() => return Ok(()),
                Ok(resp) => {
                    let status = resp.status();
                    let txt = resp.text().await.unwrap_or_default();
                    last_err = anyhow!("R2 PUT {} failed ({}): {}", key, status, txt);
                }
                Err(e) => {
                    last_err = e.into();
                }
            }
            if attempt < 3 {
                tokio::time::sleep(Duration::from_millis(350 * (1 << attempt))).await;
            }
        }
        Err(last_err)
    }

    /// List all object keys under `prefix` using S3 ListObjectsV2 pagination.
    pub async fn list_keys(&self, prefix: &str) -> Result<Vec<String>> {
        let uri = format!("/{}", self.bucket);
        let empty_hash = Self::sha256_hex(&[]);
        let mut all_keys = Vec::new();
        let mut token: Option<String> = None;

        loop {
            let mut query = BTreeMap::new();
            query.insert("list-type".into(), "2".into());
            query.insert("max-keys".into(), "1000".into());
            if !prefix.is_empty() {
                query.insert("prefix".into(), prefix.to_string());
            }
            if let Some(ref t) = token {
                query.insert("continuation-token".into(), t.clone());
            }

            let headers = self.sign_headers("GET", &uri, &query, &empty_hash, &[])?;
            let qs = query
                .iter()
                .map(|(k, v)| {
                    format!(
                        "{}={}",
                        Self::uri_encode(k, true),
                        Self::uri_encode(v, true)
                    )
                })
                .collect::<Vec<_>>()
                .join("&");
            let url = format!("{}{}?{}", self.endpoint, uri, qs);

            let resp = self
                .client
                .get(&url)
                .headers(headers)
                .send()
                .await
                .with_context(|| format!("ListObjectsV2 prefix={}", prefix))?;
            if !resp.status().is_success() {
                let status = resp.status();
                let txt = resp.text().await.unwrap_or_default();
                anyhow::bail!("R2 ListObjectsV2 failed ({}): {}", status, txt);
            }
            let xml = resp.text().await?;
            for key in extract_xml_tags(&xml, "Key") {
                all_keys.push(unescape_xml(&key));
            }

            let truncated = extract_xml_tags(&xml, "IsTruncated")
                .first()
                .map(|s| s == "true")
                .unwrap_or(false);
            if truncated {
                token = extract_xml_tags(&xml, "NextContinuationToken")
                    .into_iter()
                    .next()
                    .map(|s| unescape_xml(&s));
                if token.is_none() {
                    break;
                }
            } else {
                break;
            }
        }

        Ok(all_keys)
    }
}

fn extract_xml_tags(xml: &str, tag: &str) -> Vec<String> {
    let open = format!("<{}>", tag);
    let close = format!("</{}>", tag);
    let mut out = Vec::new();
    let mut rest = xml;
    while let Some(start) = rest.find(&open) {
        let after = &rest[start + open.len()..];
        if let Some(end) = after.find(&close) {
            out.push(after[..end].to_string());
            rest = &after[end + close.len()..];
        } else {
            break;
        }
    }
    out
}

fn unescape_xml(s: &str) -> String {
    s.replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
}
