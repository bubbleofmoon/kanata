export const roles = Object.freeze(['base', 'fabric', 'skin', 'face', 'hair', 'metal', 'leather', 'eyes', 'keep']);
const patterns = [
  ['keep', /iris|lash|eyeline|brow|highlight|decal|mouth|teeth|ガラス|舌|牙|唇|まつ毛|眉|睫|口腔|玻璃|透明|标识/i],
  ['eyes', /eye|瞳|白目|眼/i],
  ['metal', /metal|brass|chrome|silver|gold|alloy|金属|金具|飾り|扣|链|拉链/i],
  ['hair', /hair|bangs|ponytail|fringe|髪|前发|头发|髮|发梢|发丝|刘海/i],
  ['face', /face|facial|顔|脸|面部|臉/i],
  ['skin', /skin|flesh|body|hand|neck|皮肤|肌|手掌|首元/i],
  ['leather', /leather|strap|boots?|belt|bag|皮革|靴|包|背带/i],
  ['fabric', /cloth|fabric|jacket|scarf|skirt|shirt|sleeve|dress|denim|服|衣|围巾|裤|布|袖|裙|袜/i]
];

export function collectSlots(root, overrides = {}) {
  const rows = [];
  function visit(node, path) {
    if (node.userData.isKanataOutline) return;
    if (node.isMesh && !node.isInstancedMesh && node.geometry?.attributes?.position && node.material) {
      const list = Array.isArray(node.material) ? node.material : [node.material];
      const slots = list.map((material, index) => {
        const key = path + ':' + index;
        const label = material.name || node.name || '材质 ' + key;
        const explicit = node.userData.characterRole || material.userData.characterRole;
        let role = Object.hasOwn(overrides, key) ? overrides[key] : explicit;
        const origin = role ? 'assigned' : 'inferred';
        if (material.isMToonMaterial && material.isOutline) role = 'keep';
        if (!role) {
          const search = (text) => patterns.find(([, re]) => re.test(text))?.[0];
          role = search(material.name) || search(node.name);
          if (!role && material.transparent && !material.alphaTest) role = 'keep';
          if (!role && material.metalness > 0.65) role = 'metal';
          if (!role) role = material.isMeshBasicMaterial && material.map ? 'keep' : 'base';
        }
        if (!roles.includes(role)) throw new Error('无法识别材质部位 ' + role);
        return { key, label, role, material, origin };
      });
      rows.push({ mesh: node, original: node.material, geometry: node.geometry, slots });
    }
    node.children.filter((o) => !o.userData.isKanataOutline)
      .forEach((child, i) => visit(child, path + '.' + i));
  }
  visit(root, '0');
  return rows;
}
