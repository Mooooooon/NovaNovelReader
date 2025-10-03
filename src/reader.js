import chalk from 'chalk';
import readline from 'node:readline';
import wrapAnsi from 'wrap-ansi';

export async function readChapterInteractive({ source, novel, chapter, content }) {
  const reader = new TerminalReader({ source, novel });
  await reader.start(chapter, content);
}

class TerminalReader {
  constructor({ source, novel }) {
    this.source = source;
    this.novel = novel;
    this.stdin = process.stdin;
    this.stdout = process.stdout;
    this.currentChapter = null;
    this.currentContent = null;
    this.pages = [];
    this.pageIndex = 0;
    this.exitPromise = null;
    this.resolveExit = null;
    this.statusMessage = null;
    this.statusTimer = null;
    this.keyQueue = Promise.resolve();
  }

  async start(initialChapter, preloadedContent) {
    this.prepareTerminal();
    try {
      await this.loadChapter(initialChapter, preloadedContent);
      this.render();
      await this.waitForExit();
    } finally {
      this.cleanupTerminal();
    }
  }

  prepareTerminal() {
    readline.emitKeypressEvents(this.stdin);
    if (this.stdin.isTTY) {
      this.stdin.setRawMode(true);
    }
    this.stdin.resume();
    this.hideCursor();
    this.onKeyPress = (str, key) => {
      this.enqueue(async () => {
        await this.handleKeyPress(str, key);
      });
    };
    this.stdin.on('keypress', this.onKeyPress);
    this.exitPromise = new Promise((resolve) => {
      this.resolveExit = resolve;
    });
  }

  cleanupTerminal() {
    this.clearStatusTimer();
    this.showCursor();
    if (this.stdin.isTTY) {
      this.stdin.setRawMode(false);
    }
    this.stdin.pause();
    this.stdin.removeListener('keypress', this.onKeyPress);
  }

  hideCursor() {
    if (this.stdout.isTTY) {
      this.stdout.write('\u001B[?25l');
    }
  }

  showCursor() {
    if (this.stdout.isTTY) {
      this.stdout.write('\u001B[?25h');
    }
  }

  waitForExit() {
    return this.exitPromise;
  }

  enqueue(action) {
    this.keyQueue = this.keyQueue
      .then(() => action())
      .catch((error) => {
        this.flashMessage(`操作失败：${error.message}`);
      });
  }

  async handleKeyPress(str, key) {
    if (!key) {
      return;
    }

    if (key.ctrl && key.name === 'c') {
      this.exit();
      return;
    }

    switch (key.name) {
      case 'q':
      case 'escape':
        this.exit();
        break;
      case 'space':
      case 'return':
      case 'enter':
      case 'down':
      case 'right':
      case 'n':
        await this.goNext();
        break;
      case 'up':
      case 'left':
      case 'p':
        await this.goPrev();
        break;
      default:
        break;
    }
  }

  async loadChapter(chapter, preloadedContent) {
    this.clearStatusTimer();

    const enrichedChapter = {
      ...chapter,
      novelId: chapter?.novelId ?? this.currentChapter?.novelId ?? this.novel?.id ?? null,
    };

    const content = preloadedContent ?? (await this.source.getChapterContent(enrichedChapter));
    this.currentChapter = {
      ...enrichedChapter,
      title: content.title || enrichedChapter.title,
    };
    this.currentContent = content;
    this.pages = this.buildPages(content.paragraphs ?? []);
    this.pageIndex = 0;
    this.statusMessage = null;
  }

  buildPages(paragraphs) {
    const width = this.computeWidth();
    const pageSize = this.computePageSize();
    const lines = [];

    for (const raw of paragraphs) {
      const paragraph = raw.replace(/\r?\n/g, '').trimEnd();
      if (!paragraph) {
        continue;
      }
      const wrapped = wrapAnsi(paragraph, width, { hard: false, trim: false });
      lines.push(...wrapped.split('\n'));
      lines.push('');
    }

    if (!lines.length) {
      return [['（本章节暂无内容）']];
    }

    if (lines[lines.length - 1] === '') {
      lines.pop();
    }

    const pages = [];
    for (let index = 0; index < lines.length; index += pageSize) {
      pages.push(lines.slice(index, index + pageSize));
    }

    return pages.length ? pages : [['（本章节暂无内容）']];
  }

  computeWidth() {
    if (this.stdout.isTTY && this.stdout.columns) {
      return Math.max(40, Math.min(this.stdout.columns - 4, 110));
    }
    return 80;
  }

  computePageSize() {
    if (this.stdout.isTTY && this.stdout.rows) {
      return Math.max(10, this.stdout.rows - 8);
    }
    return 20;
  }

  render() {
    console.clear();
    const chapterTitle = this.currentChapter?.title ?? '未知章节';
    console.log(chalk.cyan(`《${this.novel.title}》`));
    console.log(chalk.cyan(chapterTitle));
    console.log(chalk.gray(`第 ${this.pageIndex + 1} / ${this.pages.length} 页`));
    console.log('');

    const page = this.pages[this.pageIndex] ?? [];
    page.forEach((line) => console.log(line));

    console.log('');
    if (this.statusMessage) {
      console.log(chalk.yellow(this.statusMessage));
    }
    console.log(chalk.gray(this.buildHintLine()));
  }

  buildHintLine() {
    const hints = ['空格/回车 下一页', 'p 上一页', 'q 返回章节列表'];
    const meta = this.currentContent?.meta ?? {};
    if (meta.nextId) {
      hints.push('末页自动跳转下一章');
    }
    if (meta.prevId) {
      hints.push('首页可返回上一章');
    }
    return hints.join(' ｜ ');
  }

  flashMessage(message, duration = 1200) {
    this.statusMessage = message;
    this.render();
    this.clearStatusTimer();
    this.statusTimer = setTimeout(() => {
      this.statusMessage = null;
      this.render();
    }, duration);
  }

  clearStatusTimer() {
    if (this.statusTimer) {
      clearTimeout(this.statusTimer);
      this.statusTimer = null;
    }
  }

  async goNext() {
    if (this.pageIndex < this.pages.length - 1) {
      this.pageIndex += 1;
      this.render();
      return;
    }

    const meta = this.currentContent?.meta ?? {};
    if (!meta.nextId) {
      this.flashMessage('已经是本章最后一页');
      return;
    }

    await this.loadAdjacentChapter('next');
  }

  async goPrev() {
    if (this.pageIndex > 0) {
      this.pageIndex -= 1;
      this.render();
      return;
    }

    const meta = this.currentContent?.meta ?? {};
    if (!meta.prevId) {
      this.flashMessage('已经是本章第一页');
      return;
    }

    await this.loadAdjacentChapter('prev');
  }

  async loadAdjacentChapter(direction) {
    const meta = this.currentContent?.meta ?? {};
    const targetId = direction === 'next' ? meta.nextId : meta.prevId;
    if (!targetId) {
      return;
    }

    const loadingText = direction === 'next' ? '正在加载下一章...' : '正在加载上一章...';
    console.clear();
    console.log(chalk.gray(loadingText));

    try {
      const chapterUrl = this.buildChapterUrl(meta, targetId);
      const chapterRef = {
        id: targetId,
        title: '',
        url: chapterUrl,
        novelId: this.currentChapter?.novelId ?? this.novel?.id ?? null,
      };
      const content = await this.source.getChapterContent(chapterRef);
      await this.loadChapter({ ...chapterRef, title: content.title }, content);
      if (direction === 'prev') {
        this.pageIndex = Math.max(0, this.pages.length - 1);
      }
      this.render();
    } catch (error) {
      this.flashMessage(`章节加载失败：${error.message}`);
    }
  }

  buildChapterUrl(meta, chapterId) {
    if (meta?.templateUrl) {
      const template = meta.templateUrl;
      const replaced = template.includes('chapterId') ? template.replace('chapterId', chapterId) : template;
      if (/^https?:/i.test(replaced)) {
        return replaced;
      }
      if (typeof this.source.resolveUrl === 'function') {
        return this.source.resolveUrl(replaced);
      }
      const base = this.source.baseUrl ?? 'https://www.alicesw.com';
      return `${base.replace(/\/$/, '')}/${replaced.replace(/^\//, '')}`;
    }
    if (meta?.sourceId) {
      const base = this.source.baseUrl ?? 'https://www.alicesw.com';
      return `${base}/book/${meta.sourceId}/${chapterId}.html`;
    }
    throw new Error('无法构造章节链接');
  }

  exit() {
    if (this.resolveExit) {
      this.resolveExit();
    }
  }
}
