export const SESSION_NOTICE_STYLES = `
  :host {
    align-items: center;
    display: flex;
    justify-content: center;
    min-block-size: 100dvh;
    padding: 24px var(--page-gutter);
  }

  section {
    align-items: center;
    display: flex;
    flex-direction: column;
    gap: 14px;
    inline-size: 100%;
    max-inline-size: 480px;
    overflow-wrap: anywhere;
    padding: 36px 28px;
    text-align: center;
  }

  h1 {
    font-family: var(--v-font-serif);
    font-size: 32px;
    font-weight: 500;
    line-height: 1.1;
    margin: 0;
  }

  p {
    color: var(--v-text-muted);
    line-height: 1.55;
    margin: 0;
  }
`;
