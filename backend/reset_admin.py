import hashlib, sqlite3

new_password = "admin123"
h = hashlib.sha256(new_password.encode()).hexdigest()
c = sqlite3.connect(r"C:\Users\hamed\app-synclean\backend\calsync.db")
c.execute('UPDATE users SET hashed_password=? WHERE username="admin"', (h,))
c.commit()
print("Mot de passe réinitialisé ✓")
c.close()