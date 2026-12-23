// Run: node src/lib/utils/links.check.ts
import { linkEmbed, linkImage, linkLabel, parseLinks } from './links.ts';

const must = (cond: boolean, msg: string) => {
  if (!cond) throw new Error(msg);
};
const bad = (url: string) => parseLinks([{ url, name: '' }]) === null;

must(bad('javascript:alert(1)') && bad('http://a.com') && bad('a.com'), 'only https');
must(parseLinks([{ url: ' ', name: '' }])?.length === 0, 'blank row dropped');
must(parseLinks([{ url: '', name: 'Week 1' }]) === null, 'name without link');
must(linkLabel('https://docs.google.com/presentation/d/abc/edit') === 'Google Slides', 'slides label');
must(linkLabel('https://www.github.com/a/b') === 'GitHub', 'github label');
must(linkLabel('https://example.org/x') === 'example.org', 'host label');
must(linkEmbed('https://docs.google.com/presentation/d/abc/edit#slide=1') === 'https://docs.google.com/presentation/d/abc/preview', 'slides embed');
must(linkEmbed('https://docs.google.com/presentation/d/e/2PACX/pub') === undefined, 'published has no preview');
must(linkEmbed('https://youtu.be/xYz_1?t=3') === 'https://www.youtube-nocookie.com/embed/xYz_1', 'short youtube');
must(linkEmbed('https://youtube.com/watch?v=xYz_1') === 'https://www.youtube-nocookie.com/embed/xYz_1', 'youtube watch');
must(linkEmbed('https://github.com/a/b') === undefined, 'no embed');
must(linkImage('https://github.com/a/b.git') === 'https://opengraph.githubassets.com/1/a/b', 'repo image');
must(linkImage('https://github.com/a') === undefined && linkImage('https://linkedin.com/in/a') === undefined, 'no image');
