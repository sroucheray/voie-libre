import type { SharedRoute } from '../../db/shared-routes';
import {
  previewLanguage,
  renderMissingPreview,
  renderRoutePreview,
} from './share-preview';

const route: SharedRoute = {
  id: 'abcdefghjk',
  name: 'Col de la <Ventouse> & "co"',
  profile: 'running',
  points: [],
  geometry: [],
  distanceMeters: 41007,
  ascentMeters: 399.4,
  durationSeconds: 8674,
  createdAt: 0,
  sharedAt: 0,
  expiresAt: 0,
};
const ORIGIN = 'https://voielibre.app';

describe('previewLanguage', () => {
  it('is French only when French comes first', () => {
    expect(previewLanguage('fr-FR,fr;q=0.9,en;q=0.8')).toBe('fr');
    expect(previewLanguage('en-US,en;q=0.9,fr;q=0.5')).toBe('en');
    expect(previewLanguage(undefined)).toBe('en');
  });
});

describe('renderRoutePreview', () => {
  it('puts the name of the route in the title, escaped', () => {
    const html = renderRoutePreview(route, ORIGIN, 'en');
    expect(html).toContain(
      '<meta property="og:title" content="Col de la &lt;Ventouse&gt; &amp; &quot;co&quot; · Voie Libre">',
    );
    expect(html).toContain('<meta name="twitter:title" content="Col de');
    expect(html).not.toContain('<Ventouse>');
  });

  it('describes the route, points to the link and uses the site image', () => {
    const html = renderRoutePreview(route, ORIGIN, 'en');
    expect(html).toContain('Running, 41.0 km, 399 m climb.');
    expect(html).toContain(
      '<meta property="og:url" content="https://voielibre.app/p/abcdefghjk">',
    );
    expect(html).toContain(
      'content="https://voielibre.app/social-preview.png"',
    );
  });

  it('speaks French when asked', () => {
    const html = renderRoutePreview(route, ORIGIN, 'fr');
    expect(html).toContain('<html lang="fr">');
    expect(html).toContain('41.0 km, 399 m de dénivelé');
  });
});

describe('renderMissingPreview', () => {
  it('has a generic title and no route name', () => {
    const html = renderMissingPreview(ORIGIN, 'en');
    expect(html).toContain('this route is no longer shared');
    expect(html).toContain('content="https://voielibre.app/"');
  });
});
