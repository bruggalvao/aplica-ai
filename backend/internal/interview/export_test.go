package interview

import "testing"

// WriteAfterCount makes write run between the two reads of each period, until the test ends.
// The tests of this package do not run in parallel, so no other test sees it.
func WriteAfterCount(t *testing.T, write func()) {
	afterCount = write
	t.Cleanup(func() { afterCount = func() {} })
}
