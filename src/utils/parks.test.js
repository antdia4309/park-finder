import { withinBounds } from './parks';

const parks = [
  { slug: 'inside', lat: 37.54, lon: -77.47 },
  { slug: 'north', lat: 37.7, lon: -77.47 },
  { slug: 'east', lat: 37.54, lon: -77.2 },
];
const view = { south: 37.5, west: -77.5, north: 37.6, east: -77.4 };

test('keeps only parks inside the map view', () => {
  expect(withinBounds(parks, view).map((p) => p.slug)).toEqual(['inside']);
});

test('keeps everything until the map reports a view', () => {
  expect(withinBounds(parks, null)).toBe(parks);
});

test('counts a park right on the edge as inside', () => {
  expect(withinBounds([{ slug: 'edge', lat: 37.6, lon: -77.4 }], view)).toHaveLength(1);
});
