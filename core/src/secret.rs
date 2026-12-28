//! OS-backed secret protection for persisted OAuth and Yggdrasil tokens.
//!
//! On Windows, secrets are protected with user-scoped DPAPI (`CryptProtectData`)
//! and stored with a versioned prefix (`dpapi:v1:<base64>`). Encryption failures
//! return an error rather than silently downgrading to plaintext. Legacy
//! plaintext values are still decoded transparently on load and re-encrypted on
//! the next save.

use anyhow::{bail, Result};

const DPAPI_PREFIX: &str = "dpapi:v1:";

#[cfg(windows)]
pub fn protect_secret(plain: &str) -> Result<String> {
    use base64::{engine::general_purpose::STANDARD, Engine as _};
    use std::ptr;
    use windows_sys::Win32::Foundation::LocalFree;
    use windows_sys::Win32::Security::Cryptography::{
        CryptProtectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };

    if plain.is_empty() || plain.starts_with(DPAPI_PREFIX) {
        return Ok(plain.to_string());
    }
    let bytes = plain.as_bytes();
    let input = CRYPT_INTEGER_BLOB {
        cbData: bytes.len() as u32,
        pbData: bytes.as_ptr() as *mut u8,
    };
    let mut output = CRYPT_INTEGER_BLOB {
        cbData: 0,
        pbData: ptr::null_mut(),
    };
    // SAFETY: `input` points to valid UTF-8 bytes for the duration of the call,
    // and `output.pbData` is freed with `LocalFree` immediately after copying.
    let ok = unsafe {
        CryptProtectData(
            &input,
            ptr::null(),
            ptr::null(),
            ptr::null_mut(),
            ptr::null_mut(),
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut output,
        )
    };
    if ok == 0 || output.pbData.is_null() || output.cbData == 0 {
        bail!("Windows DPAPI 令牌加密失败，已拒绝明文落盘");
    }
    let protected = unsafe { std::slice::from_raw_parts(output.pbData, output.cbData as usize) };
    let encoded = format!("{DPAPI_PREFIX}{}", STANDARD.encode(protected));
    unsafe {
        LocalFree(output.pbData as _);
    }
    Ok(encoded)
}

#[cfg(not(windows))]
pub fn protect_secret(plain: &str) -> Result<String> {
    Ok(plain.to_string())
}

#[cfg(windows)]
pub fn unprotect_secret(stored: &str) -> Option<String> {
    use base64::{engine::general_purpose::STANDARD, Engine as _};
    use std::ptr;
    use windows_sys::Win32::Foundation::LocalFree;
    use windows_sys::Win32::Security::Cryptography::{
        CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };

    if stored.is_empty() {
        return None;
    }
    let Some(payload) = stored.strip_prefix(DPAPI_PREFIX) else {
        // Legacy plaintext token — accept seamlessly so upgrades keep login state.
        return Some(stored.to_string());
    };
    let cipher = STANDARD.decode(payload).ok()?;
    if cipher.is_empty() {
        return None;
    }
    let input = CRYPT_INTEGER_BLOB {
        cbData: cipher.len() as u32,
        pbData: cipher.as_ptr() as *mut u8,
    };
    let mut output = CRYPT_INTEGER_BLOB {
        cbData: 0,
        pbData: ptr::null_mut(),
    };
    // SAFETY: `input` points to `cipher` for the call duration; `output.pbData`
    // is copied into an owned `Vec<u8>` and released with `LocalFree`.
    let ok = unsafe {
        CryptUnprotectData(
            &input,
            ptr::null_mut(),
            ptr::null_mut(),
            ptr::null_mut(),
            ptr::null_mut(),
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut output,
        )
    };
    if ok == 0 || output.pbData.is_null() {
        return None;
    }
    let plain =
        unsafe { std::slice::from_raw_parts(output.pbData, output.cbData as usize) }.to_vec();
    unsafe {
        LocalFree(output.pbData as _);
    }
    String::from_utf8(plain).ok()
}

#[cfg(not(windows))]
pub fn unprotect_secret(stored: &str) -> Option<String> {
    if stored.is_empty() {
        None
    } else {
        Some(stored.to_string())
    }
}

pub fn is_protected(value: &str) -> bool {
    value.starts_with(DPAPI_PREFIX)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips_secret_and_migrates_plaintext() {
        let raw = "eyJhbGciOiJSUzI1NiJ9.mock-minecraft-token-value";
        let encrypted = protect_secret(raw).unwrap();
        #[cfg(windows)]
        {
            assert!(is_protected(&encrypted));
            assert!(!encrypted.contains(raw));
            assert_eq!(protect_secret(&encrypted).unwrap(), encrypted);
        }
        assert_eq!(unprotect_secret(&encrypted).as_deref(), Some(raw));
        // Transparent migration from pre-v0.2 plaintext values.
        assert_eq!(unprotect_secret(raw).as_deref(), Some(raw));
        // Corrupted DPAPI payload fails closed.
        assert_eq!(unprotect_secret("dpapi:v1:!!!not-base64!!!"), None);
    }
}
