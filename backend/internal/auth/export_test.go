package auth

// WrapHash lets a test watch and hold the password hashing, to fill every slot on purpose.
func (a *Auth) WrapHash(wrap func(hash func(string) string) func(string) string) {
	a.hash = wrap(a.hash)
}
