/** Header and two-column layout shared by the Couple portal pages from the design handoff. */
export const COUPLE_PAGE_STYLES = `
  :host {
    display: flex;
    flex-direction: column;
    gap: 20px;
  }

  .head {
    align-items: flex-end;
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    justify-content: space-between;
  }

  h1 {
    font-family: var(--v-font-serif);
    font-size: 40px;
    font-weight: 500;
    line-height: 1.1;
    margin: 4px 0 0;
  }

  h2 {
    font-size: 16px;
    font-weight: 600;
    margin: 0;
  }

  .row {
    align-items: center;
    display: flex;
    gap: 10px;
    justify-content: space-between;
  }

  .cols {
    align-items: flex-start;
    display: flex;
    flex-wrap: wrap;
    gap: 20px;
  }

  .wide {
    display: flex;
    flex: 999 1 520px;
    flex-direction: column;
    gap: 16px;
    min-width: 0;
  }

  .narrow {
    display: flex;
    flex: 1 1 320px;
    flex-direction: column;
    gap: 14px;
  }

  .box {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 20px 22px;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .pair {
    display: grid;
    gap: 12px;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr));
  }

  fieldset {
    border: 0;
    margin: 0;
    min-inline-size: 0;
    padding: 0;
  }

  .problem {
    color: var(--v-danger);
    font-size: 13px;
  }

  .facts {
    display: grid;
    gap: 10px;
    margin: 0;
  }

  .facts div {
    display: flex;
    font-size: 14px;
    gap: 12px;
    justify-content: space-between;
  }

  .facts dt {
    color: var(--v-text-muted);
  }

  .facts dd {
    font-weight: 600;
    margin: 0;
    text-align: end;
  }

  .muted {
    color: var(--v-text-muted);
  }

  .number {
    align-items: center;
    background: var(--v-secondary);
    border-radius: 13px;
    color: var(--v-primary);
    display: flex;
    flex: none;
    font-size: 13px;
    font-weight: 600;
    height: 26px;
    justify-content: center;
    width: 26px;
  }

  .note {
    color: var(--v-text-muted);
    font-size: 13px;
    line-height: 1.5;
    padding: 16px 20px;
  }
`;
