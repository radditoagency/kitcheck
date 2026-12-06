// Reference data about Elementor element types and widgets.
//
// These lists are maintained by hand. If kitcheck reports a core widget as
// unknown, or puts a widget in the wrong group, please open an issue or a
// pull request that edits this file.

/** Element types that hold other elements. */
export const CONTAINER_EL_TYPES = new Set(['section', 'column', 'container']);

/** All classic element types. Atomic (Elementor 4) types start with "e-". */
export const CLASSIC_EL_TYPES = new Set(['section', 'column', 'container', 'widget']);

/** Widgets that ship with the free Elementor plugin. */
export const FREE_WIDGETS = new Set([
  'heading',
  'image',
  'text-editor',
  'video',
  'button',
  'divider',
  'spacer',
  'google_maps',
  'icon',
  'image-box',
  'icon-box',
  'star-rating',
  'image-carousel',
  'image-gallery',
  'icon-list',
  'counter',
  'progress',
  'testimonial',
  'tabs',
  'accordion',
  'toggle',
  'social-icons',
  'alert',
  'audio',
  'shortcode',
  'html',
  'menu-anchor',
  'sidebar',
  'read-more',
  'text-path',
  'nested-tabs',
  'nested-accordion',
  'link-in-bio',
]);

/** Widgets that need Elementor Pro. */
export const PRO_WIDGETS = new Set([
  'posts',
  'portfolio',
  'gallery',
  'form',
  'login',
  'slides',
  'nav-menu',
  'animated-headline',
  'price-list',
  'price-table',
  'flip-box',
  'call-to-action',
  'media-carousel',
  'testimonial-carousel',
  'reviews',
  'table-of-contents',
  'countdown',
  'share-buttons',
  'blockquote',
  'facebook-button',
  'facebook-comments',
  'facebook-embed',
  'facebook-page',
  'template',
  'global',
  'lottie',
  'hotspot',
  'paypal-button',
  'stripe-button',
  'progress-tracker',
  'code-highlight',
  'video-playlist',
  'sitemap',
  'search-form',
  'search',
  'author-box',
  'post-comments',
  'post-navigation',
  'post-info',
  'archive-posts',
  'theme-site-logo',
  'theme-site-title',
  'theme-page-title',
  'theme-post-title',
  'theme-post-excerpt',
  'theme-post-content',
  'theme-post-featured-image',
  'theme-archive-title',
  'loop-grid',
  'loop-carousel',
  'mega-menu',
  'nested-carousel',
  'off-canvas',
  'taxonomy-filter',
]);

/** Widget type prefixes that belong to free Elementor. */
export const FREE_WIDGET_PREFIXES = ['wp-widget-'];

/** Widget type prefixes that belong to Elementor Pro. */
export const PRO_WIDGET_PREFIXES = ['woocommerce-', 'wc-'];

/** Widgets that may contain child elements (nested elements). */
export const NESTED_WIDGETS = new Set(['mega-menu', 'off-canvas']);
export const NESTED_WIDGET_PREFIXES = ['nested-'];

/**
 * Common addon plugins, matched by widget type prefix. Used only to make
 * messages more helpful; any widget not in the lists above is reported as
 * an addon widget whether or not its prefix is listed here.
 */
export const ADDON_PREFIXES = [
  ['eael-', 'Essential Addons for Elementor'],
  ['tp-', 'The Plus Addons for Elementor'],
  ['premium-', 'Premium Addons for Elementor'],
  ['uael-', 'Ultimate Addons for Elementor'],
  ['ha-', 'Happy Addons'],
  ['jet-', 'a JetPlugins (Crocoblock) plugin'],
  ['elementskit-', 'ElementsKit'],
  ['ekit-', 'ElementsKit'],
  ['wpr-', 'Royal Elementor Addons'],
  ['pp-', 'PowerPack for Elementor'],
];

/** Template types Elementor uses in library exports. */
export const TEMPLATE_TYPES = new Set([
  'page',
  'section',
  'container',
  'header',
  'footer',
  'single',
  'single-post',
  'single-page',
  'archive',
  'search-results',
  'error-404',
  'popup',
  'loop-item',
  'product',
  'product-archive',
  'widget',
  'kit',
  'landing-page',
  'wp-page',
  'wp-post',
]);

/** Template types that are Elementor Pro features. */
export const PRO_TEMPLATE_TYPES = new Set([
  'header',
  'footer',
  'single',
  'single-post',
  'single-page',
  'archive',
  'search-results',
  'error-404',
  'popup',
  'loop-item',
  'product',
  'product-archive',
  'widget',
]);

/**
 * Minimum Elementor version needed by some features. Kept deliberately
 * short: only features whose first version is well established.
 */
export const MIN_VERSIONS = {
  container: '3.6.0',
  atomic: '4.0.0',
};

export function isAtomicType(type) {
  return typeof type === 'string' && type.startsWith('e-');
}

export function classifyWidget(widgetType) {
  if (isAtomicType(widgetType)) return 'core';
  if (FREE_WIDGETS.has(widgetType)) return 'core';
  if (FREE_WIDGET_PREFIXES.some((p) => widgetType.startsWith(p))) return 'core';
  if (PRO_WIDGETS.has(widgetType)) return 'pro';
  if (PRO_WIDGET_PREFIXES.some((p) => widgetType.startsWith(p))) return 'pro';
  return 'addon';
}

export function guessAddon(widgetType) {
  const hit = ADDON_PREFIXES.find(([prefix]) => widgetType.startsWith(prefix));
  return hit ? hit[1] : null;
}

export function canHaveChildren(widgetType) {
  if (isAtomicType(widgetType)) return false;
  if (NESTED_WIDGETS.has(widgetType)) return true;
  return NESTED_WIDGET_PREFIXES.some((p) => widgetType.startsWith(p));
}
