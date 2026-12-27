import { expect, test } from '@playwright/test'

// TEMPORÁRIO, prova P2 da APAI-48: falha de propósito e é desfeito com git revert.
test('falha de propósito', () => {
  expect(1).toBe(2)
})
