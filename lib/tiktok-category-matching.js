const text = value => String(value ?? '').trim();
const key = value => text(value).toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();

function availableTikTokLeaf(category) {
  return category?.leafCategoryTreeNode === true
    && (!category.permissionStatuses?.length || category.permissionStatuses.includes('AVAILABLE'));
}

function tiktokCategoryIndex(categories = []) {
  const byId = new Map();
  const byPath = new Map();
  const byName = new Map();
  const toolLeaves = new Map();
  const toolsFamily = new Set(['tools', 'hardware', 'tools and hardware', 'tools and test equipment', 'tools and instruments', 'power tools']);
  const add = (map, name, category) => {
    if (name) map.set(name, map.has(name) ? null : category);
  };
  for (const category of categories) {
    if (!category.leafCategoryTreeNode || !category.categoryId) continue;
    if (availableTikTokLeaf(category)) byId.set(text(category.categoryId), category);
    add(byPath, key(category.fullName), category);
    add(byName, key(category.name), category);
    if (toolsFamily.has(key(text(category.fullName).split('>')[0]))) add(toolLeaves, key(category.name), category);
  }
  return {
    byId,
    match(productType) {
      const name = key(productType);
      if (!name) return null;
      const parts = text(productType).split('>');
      const leaf = key(parts.at(-1));
      const comboAlias = leaf === 'combination kits' && parts.slice(0, -1).some(part => key(part) === 'power tools')
        ? toolLeaves.get('power tool combo kits') : null;
      const category = parts.length === 1 ? byName.get(name)
        : byPath.has(name) ? byPath.get(name)
          : toolsFamily.has(key(parts[0])) ? (toolLeaves.has(leaf) ? toolLeaves.get(leaf) : comboAlias) : null;
      return category && byId.has(text(category.categoryId)) ? category : null;
    }
  };
}

module.exports = { availableTikTokLeaf, tiktokCategoryIndex };
