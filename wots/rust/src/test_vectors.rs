#[cfg(test)]
mod vectors {
    use crate::*;

    fn unhex(s: &str) -> Vec<u8> {
        (0..s.len() / 2).map(|i| u8::from_str_radix(&s[2 * i..2 * i + 2], 16).unwrap()).collect()
    }
    fn hex(b: &[u8]) -> String {
        b.iter().map(|x| format!("{x:02x}")).collect()
    }

    /// The same vector as websites/packages/wots-c and the JS signer.
    #[test]
    fn pinned_vector() {
        let seed: [u8; 32] = unhex("0707070707070707070707070707070707070707070707070707070707070707").try_into().unwrap();
        let message: [u8; 32] = unhex("414a535c656e778089929ba4adb6bfc8d1dae3ecf5fe071019222b343d464f58").try_into().unwrap();
        let s = scheme_seed(&seed);
        assert_eq!(hex(&s), "3f35a4a86eeaf2a2a05134de3a7022984ba268f02043827e274ea94c2f47cff0");
        let pp = public_param(&s);
        assert_eq!(hex(&pp), "9d60352e64064cf9650c237274c9390c");

        let fixed_r: Randomizer = [0x11u8; 16];
        let d = message_digest(&pp, 0, 3, &fixed_r, &message);
        assert_eq!(hex(&d), "01ec88ab63339114d8a50b230945f581");
        assert!(!is_codeword(&d));

        let start: Digest = [0x22u8; 16];
        assert_eq!(hex(&chain(&pp, 0, 3, 5, 0, 2, &start)), "2950f75ebc9d48d197b701f57b99b88f");

        let (r, values) = wots_sign(&pp, &s, 3, &message, 0);
        assert_eq!(hex(&r), "6ffdd3d7f09216d22433cceee6412fe3");
        assert_eq!(hex(&values[0]), "e50583533017646b834e788400018f0d");
        assert_eq!(hex(&values[57]), "a564accc323756a6bb1320d1b3ec359f");
        let (cw, leaf) = wots_leaf(&pp, 0, 3, &message, &r, &values).expect("codeword");
        assert_eq!(cw[0], 0);
        assert_eq!(hex(&leaf), "dfb96fb6c4185975c0eb9d080dea761c");
    }

    #[test]
    fn keypair_sign_verify_roundtrip() {
        let seed = [7u8; 32];
        let kp = key_pair(&seed, 3, 0);
        let message: [u8; 32] = [0x41; 32];
        let (r, values) = kp.sign(&message);
        assert!(wots_verify(&kp.pp, 0, 3, &message, &r, &values, &kp.leaf));
        let mut other = message;
        other[0] ^= 1;
        assert!(!wots_verify(&kp.pp, 0, 3, &other, &r, &values, &kp.leaf));
    }
}
