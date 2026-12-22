package auth

// WrapHash lets a test watch and hold the password hashing, to fill every slot on purpose.
func (a *Auth) WrapHash(wrap func(hash func(string) string) func(string) string) {
	a.hash = wrap(a.hash)
}

// WrapVerify lets a test watch and hold the password checking of the login.
func (a *Auth) WrapVerify(wrap func(verify func(stored, password string) (bool, error)) func(stored, password string) (bool, error)) {
	a.verify = wrap(a.verify)
}
