"""Verificación compartida por las Lambdas y la pasarela local."""
import hashlib
import hmac
import secrets

ITERACIONES = 600_000


# Genera una sal aleatoria y calcula el hash de la contraseña con PBKDF2.
def hash_password(password):
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), ITERACIONES)
    return f"pbkdf2_sha256${ITERACIONES}${salt}${digest.hex()}"


# Recalcula el hash con la sal guardada y lo compara en tiempo constante.
def verificar(password, valor):
    if not valor:
        return False
    if valor.startswith("pbkdf2_sha256$"):
        _, rondas, salt, esperado = valor.split("$")
        actual = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), int(rondas)).hex()
        return hmac.compare_digest(actual, esperado)
    return False


# Devuelve solo el DNI, el nombre y el perfil del usuario.
def publico(usuario):
    return {campo: usuario[campo] for campo in ("dni", "full_name", "rol")}
