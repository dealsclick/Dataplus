const assert = require('node:assert/strict');
const { tiktokCategoryIndex } = require('../lib/tiktok-category-matching');

const leaf = (categoryId, name, fullName, permissionStatuses = ['AVAILABLE']) =>
  ({ categoryId, name, fullName, leafCategoryTreeNode: true, permissionStatuses });
const categories = tiktokCategoryIndex([
  leaf('kits', 'Power Tool Combo Kits', 'Tools & Hardware > Power Tool Combo Kits'),
  leaf('tool-batteries', 'Batteries', 'Tools & Hardware > Batteries'),
  leaf('electronics-batteries', 'Batteries', 'Electronics > Batteries'),
  leaf('tool-saw', 'Power Saws', 'Tools & Hardware > Power Saws'),
  leaf('restricted-saw', 'Power Saws', 'Professional Equipment > Power Saws', ['INVITE_ONLY']),
  leaf('denied', 'Table Saws', 'Tools & Hardware > Table Saws', ['INVITE_ONLY']),
  { categoryId: 'parent', name: 'Tools & Hardware', leafCategoryTreeNode: false }
]);
assert.equal(categories.match('Power Tool Combo Kits').categoryId, 'kits');
assert.equal(categories.match('tools and hardware > power tool combo kits').categoryId, 'kits');
assert.equal(categories.match('Tools & Hardware > Batteries').categoryId, 'tool-batteries');
assert.equal(categories.match('Tools > Power Tools > Power Tool Combo Kits').categoryId, 'kits');
assert.equal(categories.match('Tools & Test Equipment > Power Tools > Combination Kits').categoryId, 'kits');
assert.equal(categories.match('Medical > Power Tools > Combination Kits'), null);
assert.equal(categories.match('Power Saws'), null, 'restricted names still count for ambiguity');
assert.equal(categories.match('Batteries'), null, 'ambiguous leaf names require review');
assert.equal(categories.match('Tools & Hardware'), null, 'parent categories cannot be published');
assert.equal(categories.match('Power Tool'), null, 'a partial name cannot create a mapping');
assert.equal(categories.match('Table Saws'), null, 'restricted categories cannot be auto-mapped');
assert.equal(categories.byId.size, 4);
console.log('TikTok taxonomy matching passed.');
