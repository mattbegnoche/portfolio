import { memo, type ReactNode } from 'react';

export function KeptTabPanel({ shown, children }: { readonly shown: boolean; readonly children: ReactNode }) {
  return (
    <div style={{ display: shown ? 'contents' : 'none' }}>
      <HeldWhileHidden shown={shown}>{children}</HeldWhileHidden>
    </div>
  );
}

const HeldWhileHidden = memo(
  function HeldWhileHidden({ children }: { readonly shown: boolean; readonly children: ReactNode }): ReactNode {
    return children;
  },
  (_previous, next) => !next.shown,
);
