import type { SharedRoute } from '../../db/shared-routes';

export type PreviewLanguage = 'en' | 'fr';

const PROFILE_NAMES: Record<PreviewLanguage, Record<string, string>> = {
  en: { road: 'Road', gravel: 'Gravel', running: 'Running', trail: 'Trail' },
  fr: { road: 'Route', gravel: 'Gravel', running: 'Running', trail: 'Trail' },
};

const TEXTS = {
  en: {
    description: (profile: string, km: string, climb: string) =>
      `${profile}, ${km} km, ${climb} m climb. Open this route on Voie Libre.`,
    open: 'Open this route on Voie Libre',
    missingTitle: 'Voie Libre: this route is no longer shared',
    missing: 'This shared route no longer exists. Plan your own on Voie Libre.',
  },
  fr: {
    description: (profile: string, km: string, climb: string) =>
      `${profile}, ${km} km, ${climb} m de dénivelé. Ouvrez ce parcours sur Voie Libre.`,
    open: 'Ouvrir ce parcours sur Voie Libre',
    missingTitle: "Voie Libre : ce parcours n'est plus partagé",
    missing:
      "Ce parcours partagé n'existe plus. Planifiez le vôtre sur Voie Libre.",
  },
} as const;

/** `fr` when the first language asked for is French, English otherwise. */
export function previewLanguage(acceptLanguage: string | undefined) {
  return /^\s*fr\b/i.test(acceptLanguage ?? '') ? 'fr' : 'en';
}

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function page(
  title: string,
  description: string,
  url: string,
  image: string,
  language: PreviewLanguage,
  link: string,
) {
  const [t, d, u, i] = [title, description, url, image].map(escapeHtml);
  return `<!doctype html>
<html lang="${language}">
<head>
<meta charset="utf-8">
<title>${t}</title>
<meta name="description" content="${d}">
<link rel="canonical" href="${u}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Voie Libre">
<meta property="og:title" content="${t}">
<meta property="og:description" content="${d}">
<meta property="og:url" content="${u}">
<meta property="og:image" content="${i}">
<meta property="og:image:width" content="1280">
<meta property="og:image:height" content="640">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${t}">
<meta name="twitter:description" content="${d}">
<meta name="twitter:image" content="${i}">
</head>
<body>
<p><a href="${u}">${escapeHtml(link)}</a></p>
</body>
</html>
`;
}

/**
 * The page a link-preview robot reads for a shared route: the name of the route is the title, so
 * a message shows it. Robots do not run the app, which sets the same title for people only once
 * it has loaded. `origin` is the public address of the site.
 */
export function renderRoutePreview(
  route: SharedRoute,
  origin: string,
  language: PreviewLanguage,
): string {
  const texts = TEXTS[language];
  const km = (route.distanceMeters / 1000).toFixed(1);
  const climb = String(Math.round(route.ascentMeters));
  return page(
    `${route.name} · Voie Libre`,
    texts.description(PROFILE_NAMES[language][route.profile], km, climb),
    `${origin}/p/${route.id}`,
    `${origin}/social-preview.png`,
    language,
    texts.open,
  );
}

/** The page for a link whose route is gone or never existed. */
export function renderMissingPreview(
  origin: string,
  language: PreviewLanguage,
): string {
  const texts = TEXTS[language];
  return page(
    texts.missingTitle,
    texts.missing,
    `${origin}/`,
    `${origin}/social-preview.png`,
    language,
    texts.open,
  );
}
