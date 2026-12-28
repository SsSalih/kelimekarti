import { describe, expect, it } from 'vitest';
import { buildGreeting, buildInsightsStory, cleanProfileName, cleanProfilePhoto } from '../profile';
import { sanitizeSettings } from '../storage';

const weekly = {
  reviewsCount: 40,
  prevReviewsCount: 20,
  deltaPct: 100,
  accuracyPct: 85,
  activeDays: 4,
  masteredThisWeek: 3,
};
const base = {
  name: 'Deniz',
  known: 12,
  toLearn: 5,
  needsRefresh: 0,
  weekly,
  streakDays: 3,
  remainingToday: 4,
};

describe('profile settings', () => {
  it('keeps the name short and tidy', () => {
    expect(cleanProfileName('  Deniz   Ay ')).toBe('Deniz Ay');
    expect(cleanProfileName('a'.repeat(80))).toHaveLength(40);
    expect(cleanProfileName(5)).toBe('');
  });

  it('takes only small pictures held in the setting itself', () => {
    const photo = 'data:image/jpeg;base64,AAAA';
    expect(cleanProfilePhoto(photo)).toBe(photo);
    expect(cleanProfilePhoto('https://example.com/a.jpg')).toBe('');
    expect(cleanProfilePhoto('data:image/svg+xml;base64,AAAA')).toBe('');
    expect(cleanProfilePhoto(`${photo}${'A'.repeat(70_000)}`)).toBe('');
  });

  it('survives the settings check used by sync and backups', () => {
    const photo = 'data:image/png;base64,AAAA';
    expect(sanitizeSettings({ profileName: ' Deniz ', profilePhoto: photo })).toMatchObject({
      profileName: 'Deniz',
      profilePhoto: photo,
    });
  });
});

describe('insights story', () => {
  it('greets by name and by the time of day', () => {
    expect(buildGreeting('Deniz', 9)).toBe('Günaydın, Deniz!');
    expect(buildGreeting('', 20)).toBe('İyi akşamlar!');
  });

  it('tells the numbers of the week', () => {
    const story = buildInsightsStory(base).join(' ');
    expect(story).toContain('Deniz, bu hafta 4 gün uğradın, 40 tekrar yaptın');
    expect(story).toContain('12 kelimeyi cebine koydun, 5 kelime de sırada');
    expect(story).toContain('Bugünkü hedefine 4 kelime kaldı');
  });

  it('starts with a capital letter without a name, also for a new user', () => {
    const quiet = { ...weekly, reviewsCount: 0, prevReviewsCount: 0, deltaPct: null };
    expect(buildInsightsStory({ ...base, name: '' })[0]).toMatch(/^Bu hafta/);
    expect(buildInsightsStory({ ...base, name: '', known: 0, toLearn: 0, weekly: quiet })[0]).toMatch(/^Daha yolun/);
    expect(buildInsightsStory({ ...base, weekly: quiet })[0]).toContain('seni özledim');
  });
});
