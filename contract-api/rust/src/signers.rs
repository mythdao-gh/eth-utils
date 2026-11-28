//! ArbitrarySigner + ERC-1271 preflight (Rust). Parity with the TS
//! signers.ts: no 65-byte assumptions (SLH-DSA Cells are 7,856 bytes);
//! verification is always the contract's isValidSignature magic check.

use async_trait::async_trait;
use flow_encoding::keccak256;
use serde_json::Value;

pub const ERC1271_MAGIC: &str = "0x1626ba7e";

/// The 1271 isValidSignature(bytes32,bytes) calldata (selector 0x1626ba7e).
pub fn is_valid_signature_calldata(hash: &str, signature: &str) -> Result<String, String> {
    let h = unhex(hash)?;
    if h.len() != 32 {
        return Err("hash must be 32 bytes".into());
    }
    let sig = unhex(signature)?;
    let mut out = unhex(ERC1271_MAGIC)?;
    out.extend(&h); // bytes32 arg
    out.extend(word(64)); // bytes offset (after both head words)
    out.extend(word(sig.len() as u64));
    out.extend(pad32(&sig));
    Ok(format!("0x{}", hex(&out)))
}

fn unhex(s: &str) -> Result<Vec<u8>, String> {
    let h = s.strip_prefix("0x").ok_or("0x required")?;
    (0..h.len() / 2)
        .map(|i| u8::from_str_radix(&h[i * 2..i * 2 + 2], 16).map_err(|_| "bad hex".to_string()))
        .collect()
}

fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}

fn word(v: u64) -> Vec<u8> {
    let mut w = vec![0u8; 32];
    w[24..].copy_from_slice(&v.to_be_bytes());
    w
}

fn pad32(d: &[u8]) -> Vec<u8> {
    let mut o = d.to_vec();
    o.extend(std::iter::repeat(0u8).take((32 - d.len() % 32) % 32));
    o
}

/// Arbitrary signers (no 65-byte assumption): a 4337 owner, a Cell
/// (SLH-DSA raw), a Safe (safe-message wrap), or an EOA.
#[async_trait]
pub trait ArbitrarySigner: Send + Sync {
    /// The signer's address (EOA) or owning contract (Cell/Safe).
    fn address(&self) -> &str;
    /// Sign the raw 32-byte digest. Bytes are scheme-defined.
    async fn sign_digest(&self, digest: &str) -> Result<String, String>;
    /// Signature scheme tag (informational, for the registry/UI).
    fn scheme(&self) -> &'static str;
}

/// A read provider that can staticcall the 1271 check.
#[async_trait]
pub trait ReadProvider: Send + Sync {
    async fn call(&mut self, to: &str, data: &str) -> Result<String, String>;
}

/// Ahead-of-time validity check: staticcall isValidSignature.
/// Returns false (never throws) on revert / wrong magic.
pub async fn verify_contract_signature(
    provider: &mut dyn ReadProvider,
    contract: &str,
    hash: &str,
    signature: &str,
) -> bool {
    let data = match is_valid_signature_calldata(hash, signature) {
        Ok(d) => d,
        Err(_) => return false,
    };
    match provider.call(contract, &data).await {
        Ok(result) => result.to_lowercase().starts_with(ERC1271_MAGIC),
        Err(_) => false,
    }
}

/// Sign and preflight: the signature is verified BEFORE it is relied on.
pub async fn sign_and_verify(
    signer: &dyn ArbitrarySigner,
    digest: &str,
    provider: &mut dyn ReadProvider,
) -> Result<String, String> {
    let sig = signer.sign_digest(digest).await?;
    if !verify_contract_signature(provider, signer.address(), digest, &sig).await {
        return Err(format!("ERC-1271 preflight failed for {} ({})", signer.address(), signer.scheme()));
    }
    Ok(sig)
}

/// keccak256 EIP-191 personal_sign digest of a message (bytes or text).
pub fn personal_sign_digest(message: &[u8]) -> String {
    let prefix = format!("\x19Ethereum Signed Message:\n{}", message.len());
    let mut full = prefix.into_bytes();
    full.extend(message);
    format!("0x{}", hex(&keccak256(&full)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn is_valid_signature_calldata_layout() {
        let hash = format!("0x{}", "ab".repeat(32));
        let sig = "0xdeadbeef";
        let data = is_valid_signature_calldata(&hash, sig).unwrap();
        assert!(data.starts_with(ERC1271_MAGIC), "selector");
        assert_eq!((data.len() - 2) / 2, 4 + 32 + 32 + 32 + 32, "4B selector + 32 hash + 64 offset + 32 len + 4 padded");
        assert!(data.contains("deadbeef"));
    }

    struct MockProvider(bool);
    #[async_trait]
    impl ReadProvider for MockProvider {
        async fn call(&mut self, _to: &str, _data: &str) -> Result<String, String> {
            if self.0 {
                Ok(format!("0x1626ba7e{}", "00".repeat(28)))
            } else {
                Err("revert".into())
            }
        }
    }

    struct TestSigner;
    #[async_trait]
    impl ArbitrarySigner for TestSigner {
        fn address(&self) -> &str { "0x2222222222222222222222222222222222222222" }
        fn scheme(&self) -> &'static str { "slhdsa-raw" }
        async fn sign_digest(&self, _d: &str) -> Result<String, String> { Ok("0x7856".into()) }
    }

    #[tokio::test]
    async fn preflight_passes_and_fails_cleanly() {
        let hash = format!("0x{}", "cd".repeat(32));
        let mut good = MockProvider(true);
        assert!(verify_contract_signature(&mut good, "0x2222222222222222222222222222222222222222", &hash, "0x1234").await);
        let mut bad = MockProvider(false);
        assert!(!verify_contract_signature(&mut bad, "0x2222222222222222222222222222222222222222", &hash, "0x1234").await);
        let s = TestSigner;
        match sign_and_verify(&s, &hash, &mut MockProvider(true)).await {
            Ok(sig) => assert!(sig.starts_with("0x")),
            Err(e) => panic!("sign_and_verify failed: {e}"),
        }
        assert!(sign_and_verify(&s, &hash, &mut MockProvider(false)).await.is_err());
    }
}
