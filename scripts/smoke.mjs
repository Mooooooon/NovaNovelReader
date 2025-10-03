import { loadSourceConfigs } from '../src/config.js';
import { SourceManager } from '../src/sourceManager.js';

async function main() {
  const configs = await loadSourceConfigs();
  const manager = new SourceManager(configs);
  const source = await manager.getSource(configs[0].id);

  const categories = await source.getCategories();
  if (!categories.length) {
    throw new Error('未能获取书源分类');
  }

  const category = categories[0];
  const novels = await source.getCategoryNovels(category, { page: 1 });
  if (!novels.items.length) {
    throw new Error('分类下没有小说数据');
  }

  const novel = novels.items[0];
  const chapters = await source.getNovelChapters(novel);
  if (!chapters.length) {
    throw new Error('小说章节列表为空');
  }

  const chapter = chapters[0];
  const content = await source.getChapterContent(chapter);
  if (!content.paragraphs.length) {
    throw new Error('章节正文为空');
  }

  console.log('✅ 烟雾测试通过');
  console.log(`书源：${source.name}`);
  console.log(`分类：${category.name}`);
  console.log(`小说：${novel.title}`);
  console.log(`章节：${content.title}`);
  console.log(`段落数：${content.paragraphs.length}`);
}

main().catch((error) => {
  console.error('❌ 烟雾测试失败：', error.message);
  process.exit(1);
});
