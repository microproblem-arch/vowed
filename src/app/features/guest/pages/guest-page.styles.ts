/** Layout shared by the guest pages: a one-handed column that stays readable outdoors. */
export const GUEST_PAGE_STYLES = `
  :host {
    box-sizing: border-box;
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 16px;
    padding: 12px 16px max(24px, env(safe-area-inset-bottom));
  }

  h1 {
    font-family: var(--v-font-serif);
    font-weight: 500;
    line-height: 1.1;
    margin: 0;
  }

  p {
    margin: 0;
  }

  .center {
    text-align: center;
  }

  .muted {
    color: var(--v-text-muted);
    font-size: 15px;
    line-height: 1.5;
  }

  .names {
    font-family: var(--v-font-serif);
    font-size: 44px;
    line-height: 1.05;
  }

  .amp {
    color: var(--v-accent-deep);
    font-style: italic;
  }

  .row {
    align-items: center;
    display: flex;
    gap: 12px;
  }

  .spacer {
    flex: 1;
  }

  .round {
    align-items: center;
    border-radius: 22px;
    color: var(--v-text);
    display: flex;
    flex: none;
    height: 44px;
    justify-content: center;
    width: 44px;
  }

  .problem {
    background: var(--v-danger-soft);
    border-radius: 12px;
    color: var(--v-danger);
    font-size: 14px;
    line-height: 1.45;
    padding: 10px 12px;
  }

  .text-link {
    font-size: 14px;
    font-weight: 600;
    padding: 8px;
  }
`;
