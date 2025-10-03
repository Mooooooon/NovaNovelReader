import chalk from 'chalk';
import inquirer from 'inquirer';
import { loadSourceConfigs } from './config.js';
import { SourceManager } from './sourceManager.js';
import { readChapterInteractive } from './reader.js';

async function main() {
  printWelcome();
  const configs = await loadSourceConfigs();
  const manager = new SourceManager(configs);
  await showHome(menuContext(manager));
}

function menuContext(manager) {
  return { manager };
}

async function showHome(ctx) {
  while (true) {
    const choices = ctx.manager.listSources().map((source) => ({
      name: source.name,
      value: source.id,
    }));
    choices.push({ name: '退出程序', value: '__exit' });

    const { sourceId } = await inquirer.prompt([
      {
        type: 'list',
        name: 'sourceId',
        message: '请选择书源',
        choices,
        loop: false,
      },
    ]);

    if (sourceId === '__exit') {
      console.log(chalk.green('欢迎主人下次再来哦~'));
      break;
    }

    await showSource(ctx, sourceId);
  }
}

async function showSource(ctx, sourceId) {
  const source = await ctx.manager.getSource(sourceId);
  const sourceName = source.name ?? sourceId;

  while (true) {
    let categories;
    try {
      categories = await source.getCategories();
    } catch (error) {
      logError(error);
      return;
    }

    const choices = categories.map((item) => ({
      name: item.name,
      value: item,
    }));
    choices.push({ name: '返回主页', value: '__back' });

    const { category } = await inquirer.prompt([
      {
        type: 'list',
        name: 'category',
        message: `书源【${sourceName}】分类`,
        choices,
        loop: false,
      },
    ]);

    if (category === '__back') {
      break;
    }

    await showCategory(ctx, source, category);
  }
}

async function showCategory(ctx, source, category) {
  let page = 1;

  while (true) {
    let listing;
    try {
      listing = await source.getCategoryNovels(category, { page });
    } catch (error) {
      logError(error);
      return;
    }

    const { items, pagination } = listing;
    const choices = items.map((item) => ({
      name: formatNovelListItem(item),
      value: item,
    }));

    if (pagination?.hasPrev) {
      choices.unshift({ name: '上一页', value: '__prev' });
    }
    if (pagination?.hasNext) {
      choices.push({ name: '下一页', value: '__next' });
    }
    choices.push({ name: '返回分类列表', value: '__back' });

    const { action } = await inquirer.prompt([
      {
        type: 'list',
        name: 'action',
        message: `《${category.name}》第${page}页`,
        choices,
        loop: false,
      },
    ]);

    if (action === '__back') {
      break;
    }
    if (action === '__prev') {
      page = Math.max(1, page - 1);
      continue;
    }
    if (action === '__next') {
      page += 1;
      continue;
    }

    await showNovel(ctx, source, action);
  }
}

async function showNovel(ctx, source, novel) {
  while (true) {
    let chapters;
    try {
      chapters = await source.getNovelChapters(novel);
    } catch (error) {
      logError(error);
      return;
    }

    const choices = chapters.map((item) => ({
      name: item.title,
      value: item,
    }));

    choices.push({ name: '返回小说列表', value: '__back' });

    const { chapter } = await inquirer.prompt([
      {
        type: 'list',
        name: 'chapter',
        message: `请选择章节（${novel.title}）`,
        pageSize: 15,
        choices,
        loop: false,
      },
    ]);

    if (chapter === '__back') {
      break;
    }

    await showChapter(ctx, source, novel, chapter);
  }
}

async function showChapter(ctx, source, novel, chapter) {
  try {
    const content = await source.getChapterContent(chapter);
    await readChapterInteractive({ source, novel, chapter, content });
  } catch (error) {
    logError(error);
  }
}

function formatNovelListItem(item) {
  const parts = [item.title];
  if (item.author) {
    parts.push(chalk.gray(`作者：${item.author}`));
  }
  if (item.updateTime) {
    parts.push(chalk.gray(`更新：${item.updateTime}`));
  }
  return parts.join(' ');
}

function printWelcome() {
  console.log(chalk.cyan('=============================================='));
  console.log(chalk.cyan('         Nova 小说终端阅读器欢迎您           '));
  console.log(chalk.cyan('=============================================='));
}

export function logError(error) {
  console.error(chalk.red(`出现错误：${error.message}`));
}

main().catch((error) => {
  logError(error);
  process.exit(1);
});
