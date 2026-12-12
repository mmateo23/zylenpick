/** CSS references for web renderers. Resolved values follow the element's theme. */
export const pickyaloDesignTokens = {
  color: {
    bg: {
      page: "var(--bg-page)",
      pageAlt: "var(--bg-page-alt)",
      surface: "var(--bg-surface)",
      surfaceStrong: "var(--bg-surface-strong)",
    },
    text: {
      primary: "var(--text-primary)",
      secondary: "var(--text-secondary)",
      muted: "var(--text-muted)",
    },
    brand: {
      primary: "var(--brand-primary)",
      cream: "var(--brand-cream)",
      primarySoft: "var(--brand-primary-soft)",
    },
    border: {
      subtle: "var(--border-subtle)",
      strong: "var(--border-strong)",
    },
    cta: {
      primaryBg: "var(--cta-primary-bg)",
      primaryText: "var(--cta-primary-text)",
      primaryHover: "var(--cta-primary-hover)",
    },
    focus: {
      ring: "var(--focus-ring)",
    },
    selection: {
      bg: "var(--selection-bg)",
    },
    status: {
      danger: "var(--status-danger)",
      warning: "var(--status-warning)",
    },
  },
  radius: {
    sm: "var(--radius-sm)",
    md: "var(--radius-md)",
    lg: "var(--radius-lg)",
    xl: "var(--radius-xl)",
    full: "var(--radius-full)",
  },
  shadow: {
    soft: "var(--shadow-soft)",
  },
  space: {
    1: "var(--space-1)",
    2: "var(--space-2)",
    3: "var(--space-3)",
    4: "var(--space-4)",
    5: "var(--space-5)",
    6: "var(--space-6)",
    8: "var(--space-8)",
    10: "var(--space-10)",
    12: "var(--space-12)",
    16: "var(--space-16)",
  },
  typography: {
    displayFont: "var(--font-display)",
    bodyFont: "var(--font-body)",
    display: "var(--type-display)",
    title: "var(--type-title)",
    body: "var(--type-body)",
    small: "var(--type-small)",
    displayLeading: "var(--leading-display)",
    titleLeading: "var(--leading-title)",
    bodyLeading: "var(--leading-body)",
  },
  interaction: {
    duration: "var(--motion-fast)",
    easing: "var(--motion-ease)",
    controlMin: "var(--control-min)",
    focusWidth: "var(--focus-width)",
  },
} as const;

export type PickyaloDesignTokens = typeof pickyaloDesignTokens;
export type PickyaloColorTokens = PickyaloDesignTokens["color"];
export type PickyaloRadiusTokens = PickyaloDesignTokens["radius"];
export type PickyaloShadowTokens = PickyaloDesignTokens["shadow"];
export type PickyaloSpaceTokens = PickyaloDesignTokens["space"];
