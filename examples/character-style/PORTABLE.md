# 彼方 · 人物风格模板

## 双击预览

打开「角色着色室.html」，默认是新角色「汐」。选「特写」切换表情，拖动环视，点左上按钮切换旧版角色「岚」。导出的带动作模型已放入 `模型/Kanata-Shio.glb`。用主光方向看脸影和发丝亮带。切换「晴空」「暮色」「月白」或「原材质」，在「对比」中拖动中线。试自己的模型时可导入自包含的 GLB 或 VRM。随包的「样例」里先选 `kanata-passenger.vrm`，再选 `walk.vrma`。VRMA 需要 VRM 人形，GLB 使用其内置动作。

在「材质分配」中标出脸、发、服饰等部位，可以独立保存该角色的映射。导出的风格 JSON 只保存画风参数，可以跨角色复用。「坡地第三人称」实验页也能读这份 JSON。手动修改预设时保留 `version: 1` 和全部参数。

## 接到项目

将 `kanata-character-style.mjs` 放到已有 Three.js 工程。唯一的外部导入为 `three`，使用宿主的同一份 Three.js r180。预设、脸影烘焙、着色和额外描边均随模块提供。模型加载、动作、镜头和场景灯光由宿主管理。示例中的 `model` 指角色独立根节点，`light` 为方向光。

```js
import * as THREE from 'three';
import { bindCharacter, readPreset } from './kanata-character-style.mjs';

export function attachLook(model, options = {}) {
  const look = bindCharacter(model, {
    preset: 'daylight',
    head: options.head,
    slots: options.slots ?? {},
    faceBake: 128
  });
  const direction = new THREE.Vector3();
  const target = new THREE.Vector3();
  return {
    update(light, canvas) {
      light.getWorldPosition(direction);
      light.target.getWorldPosition(target);
      direction.sub(target);
      if (direction.lengthSq() === 0) return;
      look.update({
        direction: direction.normalize(),
        color: light.color,
        width: canvas.clientWidth,
        height: canvas.clientHeight
      });
    },
    useSunset() { look.setPreset('sunset'); },
    applyJson(text) { look.setPreset(readPreset(JSON.parse(text))); },
    showOriginal(value) { look.enable(!value); },
    report: look.report,
    dispose() { look.dispose(); }
  };
}
```

模型处于中性姿势时绑定一次。每帧先更新动作与骨架，再调用 `update`，最后由宿主渲染。换模前调用 `dispose` 恢复原材质与几何。GLB 可用手动槽位，VRM 可由 pixiv three-vrm 3.6.1 读取，并传 `vrm.humanoid.getRawBoneNode('head')`。若模型面向局部 −Z，可给绑定参数加 `forward: [0, 0, -1]`。未识别部位优先手动指定。不能只靠材质名分开同一图集里的多个部位。

当前网页使用 WebGL 2。自带描边或透明叠片可用 `keep` 保留原材质。头发亮带按法线和头部轴近似，刘海投影还需要宿主的阴影设置。未运行 KKS，也不含其角色、贴图或插件。

保留 `LICENSE.txt` 和 `NOTICE.txt`。项目自有部分按 PolyForm Noncommercial 1.0.0 提供。ToonLab 的脸影代码单独遵守随附 MIT 条款。示例动作的来源及许可见「样例」。
