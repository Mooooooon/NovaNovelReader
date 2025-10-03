import { load } from 'cheerio';

const DEFAULT_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,image/apng,*/*;q=0.8',
  'Accept-Language': 'zh-CN,zh;q=0.9',
  Referer: 'https://www.alicesw.com/',
};

export default class AliceSWSource {
  constructor(config) {
    this.id = config.id;
    this.name = config.name;
    this.baseUrl = (config.baseUrl ?? 'https://www.alicesw.com/').replace(/\/$/, '');
    this.categoryCache = null;
    this.chapterCache = new Map();
  }

  async getCategories() {
    if (Array.isArray(this.categoryCache) && this.categoryCache.length) {
      return this.categoryCache;
    }

    const { html } = await this.fetchHtml(this.baseUrl);
    const $ = load(html);
    const categories = [];
    $('.nav-fenlei .fenlei-item a').each((_, element) => {
      const anchor = $(element);
      const name = anchor.text().trim();
      const href = anchor.attr('href');
      if (!name || !href) {
        return;
      }
      const idMatch = href.match(/\/(?:lists|all)\/(\d+)\.html/);
      const id = idMatch ? idMatch[1] : href;
      categories.push({
        id,
        name,
        url: this.resolveUrl(href),
      });
    });

    this.categoryCache = categories;
    return categories;
  }

  async getCategoryNovels(category, { page = 1 } = {}) {
    const targetUrl = new URL(category.url ?? `/lists/${category.id}.html`, `${this.baseUrl}/`);
    if (page > 1) {
      targetUrl.searchParams.set('page', String(page));
    }

    const { html } = await this.fetchHtml(targetUrl.href);
    const $ = load(html);
    const items = [];

    $('.rec_rullist ul').each((_, element) => {
      const row = $(element);
      const titleAnchor = row.find('li.two a');
      if (!titleAnchor.length) {
        return;
      }
      const novelTitle = titleAnchor.text().trim();
      const novelHref = titleAnchor.attr('href');
      const novelIdMatch = novelHref?.match(/\/novel\/(\d+)\.html/);
      const novelId = novelIdMatch ? novelIdMatch[1] : novelHref;

      const latestAnchor = row.find('li.three a');
      const latestTitle = latestAnchor.text().trim();
      const latestHref = latestAnchor.attr('href');

      items.push({
        id: novelId,
        title: novelTitle,
        url: this.resolveUrl(novelHref),
        categoryId: category.id,
        author: row.find('li.four').text().trim(),
        latestChapter: latestTitle,
        latestChapterUrl: latestHref ? this.resolveUrl(latestHref) : '',
        wordCount: row.find('li.five').text().trim(),
        updateTime: row.find('li.six').text().trim(),
      });
    });

    const pagination = this.parsePagination($);

    return {
      items,
      pagination: {
        page,
        hasPrev: pagination.hasPrev,
        hasNext: pagination.hasNext,
        totalPages: pagination.totalPages,
      },
    };
  }

  async getNovelChapters(novel) {
    if (!novel?.id) {
      throw new Error('缺少小说编号，无法加载章节列表');
    }

    if (this.chapterCache.has(novel.id)) {
      return this.chapterCache.get(novel.id);
    }

    const chapterUrl = `/other/chapters/id/${novel.id}.html`;
    const { html } = await this.fetchHtml(chapterUrl);
    const $ = load(html);
    const chapters = [];

    $('.mulu_list li a').each((_, element) => {
      const anchor = $(element);
      const title = anchor.text().trim();
      const href = anchor.attr('href');
      if (!href) {
        return;
      }
      const chapterInfo = this.parseChapterHref(href);
      chapters.push({
        id: chapterInfo.chapterId,
        title,
        url: chapterInfo.url,
        sourceId: chapterInfo.sourceId,
        novelId: novel.id,
      });
    });

    this.chapterCache.set(novel.id, chapters);
    return chapters;
  }

  async getChapterContent(chapter) {
    if (!chapter?.url) {
      throw new Error('缺少章节地址，无法加载内容');
    }

    const { html } = await this.fetchHtml(chapter.url);
    const $ = load(html);
    const paragraphs = [];
    $('.read-content p').each((_, element) => {
      const text = $(element).text().trimEnd();
      if (text) {
        paragraphs.push(text);
      }
    });

    const pageTitle = $('title').first().text().trim();
    const inferredTitle = pageTitle ? pageTitle.split('_')[0].trim() : '';
    const meta = this.extractChapterMeta($);

    return {
      id: chapter.id,
      title: chapter.title || inferredTitle || `章节-${chapter.id}`,
      paragraphs,
      meta,
    };
  }

  resolveUrl(pathLike) {
    if (!pathLike) {
      return '';
    }
    if (/^https?:/i.test(pathLike)) {
      return pathLike;
    }
    if (pathLike.startsWith('//')) {
      return `https:${pathLike}`;
    }
    const base = `${this.baseUrl}/`;
    return new URL(pathLike.replace(/^\//, ''), base).href;
  }

  parsePagination($) {
    const pagination = $('.pagination');
    if (!pagination.length) {
      return { hasPrev: false, hasNext: false, totalPages: 1 };
    }
    const hasPrev = pagination.find('a').filter((_, el) => $(el).text().includes('上一页')).length > 0;
    const hasNext = pagination.find('a').filter((_, el) => $(el).text().includes('下一页')).length > 0;

    const totalPages = pagination.find('a, span').filter((_, el) => /\d+/.test($(el).text())).length;

    return { hasPrev, hasNext, totalPages };
  }

  parseChapterHref(href) {
    const absoluteUrl = this.resolveUrl(href);
    const match = href.match(/\/book\/(\d+)\/([^/.]+)\.html/);
    return {
      sourceId: match ? match[1] : undefined,
      chapterId: match ? match[2] : href,
      url: absoluteUrl,
    };
  }

  extractChapterMeta($) {
    const scripts = [];
    $('script').each((_, element) => {
      const content = $(element).html();
      if (content && content.includes('book.chapter')) {
        scripts.push(content);
      }
    });

    const payload = scripts.join('\n');
    const prevMatch = payload.match(/prevId\s*:\s*'([^']+)'/);
    const nextMatch = payload.match(/nextId\s*:\s*'([^']+)'/);
    const sourceMatch = payload.match(/source_id\s*:\s*(\d+)/);
    const chapterUrlMatch = payload.match(/book\.chapterUrl\s*=\s*'([^']+)'/);

    const normalize = (value) => {
      if (!value || value === '-1') {
        return null;
      }
      return value;
    };

    return {
      prevId: normalize(prevMatch?.[1]),
      nextId: normalize(nextMatch?.[1]),
      sourceId: sourceMatch?.[1] ?? null,
      templateUrl: chapterUrlMatch ? chapterUrlMatch[1] : null,
    };
  }

  async fetchHtml(pathLike) {
    const url = this.resolveUrl(pathLike);
    const response = await fetch(url, {
      headers: DEFAULT_HEADERS,
    });
    if (!response.ok) {
      throw new Error(`请求失败 (${response.status})`);
    }
    const html = await response.text();
    return { url, html };
  }
}
