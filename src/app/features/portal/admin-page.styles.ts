/** Header, panels and helpers shared by the Admin portal pages from the design handoff. */
export const ADMIN_PAGE_STYLES = `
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

  .crumbs {
    color: var(--v-text-subtle);
    font-size: 13px;
  }

  h1 {
    font-size: 30px;
    font-weight: 600;
    letter-spacing: -0.01em;
    margin: 4px 0 0;
  }

  h2 {
    font-size: 16px;
    font-weight: 600;
    margin: 0;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .row {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    justify-content: space-between;
  }

  .cols {
    align-items: flex-start;
    display: flex;
    flex-wrap: wrap;
    gap: 16px;
  }

  .box {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 22px;
  }

  .scroll {
    /* Keeps text for screen readers inside the box. Otherwise it widens the page on phones. */
    position: relative;
    overflow-x: auto;
  }

  .muted {
    color: var(--v-text-muted);
  }

  .admin-only {
    background: var(--v-text);
    border-radius: 999px;
    color: var(--v-bg);
    display: inline-flex;
    font-size: 12px;
    font-weight: 600;
    padding: 4px 10px;
  }

  .info {
    align-items: center;
    color: var(--v-text-muted);
    display: flex;
    font-size: 14px;
    gap: 12px;
    padding: 14px 18px;
  }

  .info b {
    color: var(--v-text);
  }

  .stats {
    display: grid;
    gap: 12px;
    grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  }

  .table-card {
    padding: 8px 18px 6px;
  }

  .table-title {
    padding: 12px 0 4px;
  }

  .status-cell {
    white-space: nowrap;
  }

  .value {
    font-size: 28px;
    font-weight: 600;
    line-height: 1.15;
  }

  .two {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
  }

  .two > * {
    flex: 1 1 180px;
  }

  .start {
    align-self: flex-start;
  }

  .check {
    align-items: center;
    display: flex;
    font-size: 14px;
    gap: 10px;
    min-height: 44px;
  }

  .check input {
    accent-color: var(--v-primary);
    flex-shrink: 0;
    height: 18px;
    width: 18px;
  }

  .small {
    font-size: 13px;
  }

  .problem {
    color: var(--v-danger);
    font-size: 13px;
    font-weight: 400;
  }

  .vw-input[aria-invalid='true'] {
    border-color: var(--v-danger);
  }
`;
