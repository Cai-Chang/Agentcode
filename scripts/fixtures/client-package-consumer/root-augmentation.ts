/**
 * Type compatibility commitment to external TypeScript consumers, two-file scenario: this file augments the package
 * root. [`two-file-assertions.ts`](two-file-assertions.ts) reads the result.
 */
import type {} from '@bld/bld-client-ui-slots'

declare module '@bld/bld-client-ui-slots' {
  interface SlotMap {
    'consumer.root': { kind: 'single'; scope: 'root'; owner: { readonly label: string } }
  }
  interface GlobalStandardProps {
    rootSeat: () => string
  }
}
