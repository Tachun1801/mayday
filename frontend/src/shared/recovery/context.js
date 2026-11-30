import { createContext, useContext } from 'react'

export const RecoveryContext = createContext(null)

export function useRecoveryStore() {
  const store = useContext(RecoveryContext)
  if (!store) {
    throw new Error('RecoveryContext provider is required for mutation recovery')
  }
  return store
}
