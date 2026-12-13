import hashlib
import hmac
import secrets

# OWASP's recommended scrypt settings, using 32 MB per hash.
SCRYPT_N = 2**15
SCRYPT_R = 8
SCRYPT_P = 3
SCRYPT_MAX_MEMORY = 64 * 1024 * 1024


def _scrypt(password: str, salt: bytes) -> bytes:
    return hashlib.scrypt(
        password.encode(),
        salt=salt,
        n=SCRYPT_N,
        r=SCRYPT_R,
        p=SCRYPT_P,
        maxmem=SCRYPT_MAX_MEMORY,
    )


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    return f"{salt.hex()}${_scrypt(password, salt).hex()}"


def verify_password(password: str, stored: str | None) -> bool:
    # Accounts without a password still cost a hash, so timing does not reveal them.
    salt, _, expected = (stored or f"{'00' * 16}$").partition("$")
    actual = _scrypt(password, bytes.fromhex(salt)).hex()
    return hmac.compare_digest(actual, expected)


def new_session_token() -> str:
    return secrets.token_urlsafe(32)


def hash_token(token: str) -> str:
    """Session tokens are stored hashed, so a leaked database cannot be used to sign in."""
    return hashlib.sha256(token.encode()).hexdigest()
