//! Only the public project feed supplies download identities. IPC never supplies a URL.
use reqwest::{redirect::Policy, Client, Response, Url};
use semver::Version;
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{io::Write, time::Duration};

const FEED: &str = "https://api.github.com/repos/Syhz-666/Code-musume/releases?per_page=50";
const DOWNLOAD: &str = "https://github.com/Syhz-666/Code-musume/releases/download";
const INVALID: &str = "发布文件不完整或校验信息无效，请稍后再试";
const NETWORK: &str = "无法连接 GitHub，请检查网络后重试";
const LIMIT: u64 = 512 * 1024 * 1024;

#[derive(Debug, Clone, PartialEq)]
struct Asset {
    name: String,
    url: String,
    size: u64,
    digest: String,
}

#[derive(Debug, Clone, PartialEq)]
pub(super) struct Offer {
    pub version: String,
    pub preview: bool,
    package: Asset,
    checksums: Asset,
}
impl Offer {
    pub fn size(&self) -> u64 {
        self.package.size
    }
    #[cfg(all(windows, not(any(test, feature = "e2e"))))]
    pub fn digest(&self) -> &str {
        &self.package.digest
    }
    pub fn name(&self) -> &str {
        &self.package.name
    }
}

fn asset(release: &Value, name: String, limit: u64) -> Result<Asset, String> {
    let url = format!(
        "{DOWNLOAD}/{}/{}",
        release["tag_name"].as_str().ok_or(INVALID)?,
        name
    );
    let mut matches = release["assets"]
        .as_array()
        .ok_or(INVALID)?
        .iter()
        .filter(|a| a["name"] == name);
    let item = matches.next().ok_or(INVALID)?;
    if matches.next().is_some()
        || item["state"] != "uploaded"
        || item["browser_download_url"] != url
    {
        return Err(INVALID.into());
    }
    let digest = item["digest"]
        .as_str()
        .and_then(|s| s.strip_prefix("sha256:"))
        .filter(|s| s.len() == 64 && s.bytes().all(|b| b.is_ascii_hexdigit()))
        .ok_or(INVALID)?
        .to_ascii_lowercase();
    let size = item["size"]
        .as_u64()
        .filter(|n| (1..=limit).contains(n))
        .ok_or(INVALID)?;
    Ok(Asset {
        name,
        url,
        size,
        digest,
    })
}

fn choose(bytes: &[u8], current: &str) -> Result<Option<Offer>, String> {
    let releases: Vec<Value> = serde_json::from_slice(bytes).map_err(|_| INVALID)?;
    let current = Version::parse(current).map_err(|_| "无法识别当前版本")?;
    // The project's release tags are vX.Y.Z, including GitHub prereleases.
    let newest = releases
        .iter()
        .filter_map(|r| {
            if r["draft"] != false || !r["prerelease"].is_boolean() {
                return None;
            }
            let v = Version::parse(r["tag_name"].as_str()?.strip_prefix('v')?).ok()?;
            (v.pre.is_empty() && v.build.is_empty() && v > current).then_some((v, r))
        })
        .max_by(|a, b| a.0.cmp(&b.0));
    let Some((v, r)) = newest else {
        return Ok(None);
    };
    let name = format!("code-musume_{v}_x64-setup.exe");
    Ok(Some(Offer {
        version: v.to_string(),
        preview: r["prerelease"] == true,
        package: asset(r, name, LIMIT)?,
        checksums: asset(r, "checksums.json".into(), 16384)?,
    }))
}

fn trusted_host(url: &Url) -> bool {
    url.scheme() == "https"
        && url.port().is_none()
        && url.username().is_empty()
        && url.password().is_none()
        && matches!(
            url.host_str(),
            Some("release-assets.githubusercontent.com" | "objects.githubusercontent.com")
        )
}

fn client() -> Result<Client, String> {
    Client::builder()
        .https_only(true)
        .user_agent("Code-Musume-Updater")
        .connect_timeout(Duration::from_secs(10))
        .read_timeout(Duration::from_secs(30))
        .redirect(Policy::custom(|attempt| {
            if attempt.previous().len() <= 3 && trusted_host(attempt.url()) {
                attempt.follow()
            } else {
                attempt.stop()
            }
        }))
        .retry(reqwest::retry::never())
        .build()
        .map_err(|_| NETWORK.to_owned())
}
async fn response(client: &Client, url: &str, timeout: u64) -> Result<Response, String> {
    let r = client
        .get(url)
        .timeout(Duration::from_secs(timeout))
        .send()
        .await
        .map_err(|_| NETWORK)?;
    match r.status().as_u16() {
        200 => Ok(r),
        403 | 429 => Err("GitHub 暂时限制了请求，请稍后再试".into()),
        _ => Err(format!("GitHub 请求失败（{}）", r.status().as_u16())),
    }
}

// Enforce limits on actual bytes even without Content-Length. Never buffer an installer in memory.
async fn receive(
    mut r: Response,
    mut out: impl Write,
    expected: Option<&Asset>,
) -> Result<(), String> {
    let limit = expected.map_or(2 * 1024 * 1024, |a| a.size);
    if r.content_length().is_some_and(|size| size > limit) {
        return Err(INVALID.into());
    }
    let mut hash = Sha256::new();
    let mut count = 0u64;
    while let Some(chunk) = r.chunk().await.map_err(|_| NETWORK)? {
        count += chunk.len() as u64;
        if count > limit {
            return Err(INVALID.into());
        }
        hash.update(&chunk);
        out.write_all(&chunk)
            .map_err(|_| "无法写入更新文件，请检查磁盘空间")?;
    }
    if let Some(a) = expected {
        if count != a.size || format!("{:x}", hash.finalize()) != a.digest {
            return Err("文件大小或 SHA-256 校验失败，已取消更新".into());
        }
    }
    Ok(())
}

pub(super) async fn check() -> Result<Option<Offer>, String> {
    let mut bytes = Vec::new();
    receive(response(&client()?, FEED, 20).await?, &mut bytes, None).await?;
    choose(&bytes, env!("CARGO_PKG_VERSION"))
}

fn verify_manifest(data: &[u8], pkg: &Asset) -> Result<(), String> {
    let entries: Vec<Value> =
        serde_json::from_slice(data.strip_prefix(b"\xef\xbb\xbf").unwrap_or(data))
            .map_err(|_| INVALID)?;
    let mut matches = entries.iter().filter(|e| e["file"] == pkg.name);
    if matches.next().is_none_or(|e| e["sha256"] != pkg.digest) || matches.next().is_some() {
        return Err(INVALID.into());
    }
    Ok(())
}

pub(super) async fn download(offer: &Offer, file: &mut std::fs::File) -> Result<(), String> {
    let client = client()?;
    let mut data = Vec::new();
    receive(
        response(&client, &offer.checksums.url, 20).await?,
        &mut data,
        Some(&offer.checksums),
    )
    .await?;
    verify_manifest(&data, &offer.package)?;
    receive(
        response(&client, &offer.package.url, 900).await?,
        file,
        Some(&offer.package),
    )
    .await
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    fn release(v: &str) -> Value {
        let names = [
            format!("code-musume_{v}_x64-setup.exe"),
            "checksums.json".into(),
        ];
        json!({"tag_name":format!("v{v}"),"draft":false,"prerelease":true,"assets":names.map(|name|json!({
            "name":name,"state":"uploaded","browser_download_url":format!("{DOWNLOAD}/v{v}/{name}"),
            "size":3,"digest":format!("sha256:{:x}",Sha256::digest(b"pkg"))
        }))})
    }
    #[test]
    fn numeric_order_prerelease_and_package_kind() {
        let mut draft = release("9.0.0");
        draft["draft"] = json!(true);
        let data = serde_json::to_vec(&[draft, release("0.10.0"), release("0.2.2")]).unwrap();
        let offer = choose(&data, "0.2.1").unwrap().unwrap();
        assert_eq!(offer.version, "0.10.0");
        assert!(offer.preview);
        assert_eq!(offer.name(), "code-musume_0.10.0_x64-setup.exe");
        assert_eq!(choose(&data, "0.10.0").unwrap(), None);
        assert_eq!(choose(&data, "1.0.0").unwrap(), None);
    }
    #[test]
    fn refuse_tampering_and_bad_redirects() {
        for (key, value) in [
            (
                "browser_download_url",
                json!("https://example.org/other.exe"),
            ),
            ("size", json!(LIMIT + 1)),
            ("digest", json!("sha256:123")),
            ("state", json!("new")),
        ] {
            let mut r = release("0.3.0");
            r["assets"][0][key] = value;
            assert!(choose(&serde_json::to_vec(&[r]).unwrap(), "0.2.1").is_err());
        }
        assert!(trusted_host(
            &Url::parse("https://release-assets.githubusercontent.com/file").unwrap()
        ));
        for url in [
            "http://objects.githubusercontent.com/file",
            "https://objects.githubusercontent.com.evil.invalid/",
            "https://x@objects.githubusercontent.com/",
        ] {
            assert!(!trusted_host(&Url::parse(url).unwrap()));
        }
    }
    #[tokio::test]
    async fn verifies_bom_manifest_size_and_content_without_network() {
        let pkg = choose(&serde_json::to_vec(&[release("0.3.0")]).unwrap(), "0.2.1")
            .unwrap()
            .unwrap()
            .package;
        let entry = json!({"file":pkg.name,"sha256":pkg.digest});
        let mut data = b"\xef\xbb\xbf".to_vec();
        data.extend(json!([entry]).to_string().as_bytes());
        verify_manifest(&data, &pkg).unwrap();
        assert!(verify_manifest(json!([entry, entry]).to_string().as_bytes(), &pkg).is_err());
        assert!(verify_manifest(b"[]", &pkg).is_err());
        for body in ["pkg", "bad", "long", "x"] {
            let r = axum::http::Response::new(body).into();
            assert_eq!(
                receive(r, Vec::new(), Some(&pkg)).await.is_ok(),
                body == "pkg"
            );
        }
    }
}
