# Quantumult X 资源解析器参数化 UI 协议（v2）

本协议定义资源解析器（resource parser）脚本与 Quantumult X 客户端之间，关于 **URL `#` hash 参数图形化编辑** 的接口约定。

通过该协议，解析器作者可声明脚本支持哪些 hash 参数、对应的 UI 控件类型，由 Quantumult X 客户端动态渲染参数编辑页。用户在 UI 中所做的修改会被序列化回 URL hash 后字符串。

> 协议方向：**作者实现，native 调用。**

> 客户端版本要求：**Quantumult X 1.5.6 (build 918)** 及以上。标有 **991+** 的内容需要 **Quantumult X 1.10.0 (build 991)** 及以上，标有 **992+**、**993+** 的需要 build 992、build 993 及以上。

> 嫌细节太长？直接跳到 [§10 完整样板 JS](#10-完整样板-js) 复制粘贴到脚本最前面，按需增删字段即可。给已有解析器加"资源自身的参数"，看 [§8.4](#84-给已有解析器加上这项功能要做的事) 的清单，写完用 [§12](#12-自测) 的方法在电脑上跑一遍。

**v2（991+）新增了什么**，都是"可以用"，不是"必须做"：

- 三个函数里能读到资源本身：`$resource.content`。资源自己声明的参数因此可以出现在面板里（[§8](#8-资源自身的参数991)）。
- `hashToUI` 可以返回 hash 里还没有的项（[§3.2](#32-parserhashtouihash)）。
- `hashSchema` 的项可以带 `value`，作为用户添加这一项时的初值（[§3.1](#31-parserhashschema)）。
- 只读行 `info`（[§5.5](#55-info991)）。
- 主流程里多了 `$resource.headers` 和 `$resource.url`（[§9](#9-resource-的新增字段991)）。
- **993+**：节点和分流资源也保留原始内容，面板里的 `$resource.content` 对这两类资源也有值（[§8.1](#81-面板里resourcecontent)）。
- **992+**：只读行 `info` 的说明里的网址可以点开（[§5.5](#55-info991)）。
- **992+**：面板主页按分组显示，一个分组是一整块，上方是它的标题，每一项的说明写在这一项的行内（[§4.2](#42-group-容器)）。不需要改协议，返回的分组带 `title` 即可。

旧脚本不需要任何改动。


## 1. 入口约定

作者在脚本顶层为 `$parser` 全局对象挂载三个函数：

```js
typeof $parser === 'object' &&
typeof $parser.hashSchema === 'function' &&
typeof $parser.hashToUI === 'function' &&
typeof $parser.uiToHash === 'function'
```

任一函数缺失，参数化编辑入口将不可用。


## 2. `$parser` 注入对象

`$parser` 是预先创建好的全局空对象，作者在脚本顶层为其挂载三个函数：

```js
$parser.hashSchema = function () { ... };
$parser.hashToUI   = function (hash) { ... };
$parser.uiToHash   = function (values) { ... };
```

三个函数均为 **零或单参数**，**不传 context**——作者需要读取环境信息时直接使用现有全局对象（`$environment` / `$resource` 等）。

> `$parser` 只在 native 提取这三个函数时预先存在。脚本正常解析资源时没有这个全局对象，所以建议在最前面写一行 `var $parser = $parser || {};`，两种情况下都能用，主流程也可以直接调用这三个函数。

**native 怎么取到这三个函数**：先把**整个脚本**完整执行一遍（此时 `$resource.content` 是空串，`$done` 只是把入参原样返回），然后读取 `$parser` 上这三个函数的源码文本，之后只运行这三段源码。由此有两点要注意：

- 三个函数的赋值放在脚本**最前面**。如果主流程在空内容下抛了异常，而赋值写在它后面，函数就挂不上去，面板入口不会出现。
- 这三个函数之后是脱离脚本单独运行的，见 [§7](#7-三个函数必须自包含)。

三个函数运行时能读到的 `$resource`：

| 字段 | 内容 |
|---|---|
| `link` | 编辑页文本框里当前的 URL（含 `#` 部分） |
| `tag` | 编辑页当前的标签（**991+**；之前是已保存的标签） |
| `type` | `"server"` / `"filter"` / `"rewrite"` |
| `content` | **991+**：资源的原始内容，见 [§8](#8-资源自身的参数991)；拿不到时是空串。之前固定是空串 |
| `info` | 空串 |

`console.log` 和 `$notify` 在这三个函数里不起作用。

`$environment.version` 在三个函数和主流程里都有，形如 `"iOS 18.0 v1.10.0-build991"`。需要按版本区分行为时可以这样取 build 号：

```js
var build = Number(String($environment.version || "").split("build")[1]) || 0;
```

多数情况不需要判断版本：`$resource.content` 是空串就当作没有资源参数，`$resource.headers` 不存在就不用它。


## 3. 三个函数的职责

### 3.1 `$parser.hashSchema()`

返回作者支持的全部参数 schema，**不携带用户的具体 value**。它决定"添加参数"页里列出哪些项。

返回结构：

```js
{
  version: 2,
  sections: [ <Group> ... ]
}
```

**991+**：项可以带 `value`，表示用户从"添加参数"页加上这一项时的初值（开关是 `true` / `false`，`tags` 是数组，其余是字符串）。不带 `value` 时和以前一样：开关从关开始，其余从空开始。旧版本会忽略这里的 `value`。

### 3.2 `$parser.hashToUI(hash)`

入参：当前 `#` 后字符串（不含 `#`，可能为空字符串）。

返回：面板要显示的项，每项**带 `value`**。面板显示的就是这里返回的内容，顺序也按这里的顺序。

返回结构：

```js
{
  version: 2,
  sections: [ <Group> ... ],
  unknown: "raw=stuff&iDontKnow=..." // 可选，作者未识别的参数原样字符串
}
```

- 通常只返回 hash 中**已经存在**的参数，其余的由用户从"添加参数"页自己加。
- **991+**：也可以返回 hash 里还没有的项，带上默认值，用户一打开面板就能看到。适合资源自己声明的参数（[§8](#8-资源自身的参数991)）。
- hash 为空且没有任何项要显示时返回 `sections: []`，面板会自动打开"添加参数"页。
- 返回值必须是对象，并且 `sections` 必须是数组（可以是空数组）。**991+**：不满足时面板会提示"内容无效"，并且不能保存，避免把资源原有的 `#` 清空。旧版本此时显示空面板。

### 3.3 `$parser.uiToHash(values)`

入参：UI 当前所有参数值的扁平字典：

```js
{
  emoji: "1",
  in:    ["香港", "台湾"],
  cert:  true,
  rename:"旧@新",
  __unknown: "raw=stuff&iDontKnow=..." // 透传未识别参数（如有）
}
```

返回：新的 hash 字符串（不含 `#`）。必须是字符串；**991+** 返回其他类型时面板提示"内容无效"并保持打开。

> URL 编码、参数顺序、未识别参数拼接位置、等于默认值的项写不写——**完全由作者决定**。

唯一的硬性限制来自配置文件本身：资源的 URL 写在配置行的最前面，以第一个逗号结束，所以 hash 里**不能出现未编码的半角逗号、半角空格和换行**。用 `encodeURIComponent` 处理用户输入的值即可。**991+**：面板保存时会检查，不满足就提示"内容无效"并保持打开。旧版本不检查，逗号之后的内容会在保存后被悄悄丢掉。


## 4. JSON 数据结构

### 4.1 顶层

```ts
{
  version: 2,           // 协议版本；用到 991+ 的内容时写 2，否则写 1 也可以
  sections: Group[],    // 必须是数组
  unknown?: string      // hashToUI 专属，可选
}
```

### 4.2 Group 容器

分组的 `title` 显示在"添加参数"页里。**992+**：面板主页也按分组显示，一个分组是一整块，标题在这一块的上方；之前的版本主页每一项各自一块，不显示分组标题。

```ts
{
  type: "group",
  title?: string,        // 分组标题（可选）
  description?: string,  // 可选
  items: Control[]
}
```

主页上的分组取自 `hashToUI` 的返回，"添加参数"页的分组取自 `hashSchema` 的返回。两页的规则相同（主页 992+）：

- 一个分组是一整块，组内的项依次排列，带 `title` 时标题显示在这一块的上方。没有 `title` 的分组同样是一整块，只是上方没有标题。
- 不在任何分组里的项各自一块，没有标题。想让几项挨在一起，就把它们放进同一个分组。
- 分组里没有任何一项被显示时（例如 `key` 都和前面的重复了），这个分组不出现。
- 每一项的 `description` 显示在这一项的行内、名称的下面（991 及更早显示在这一项的下方）。

用户从"添加参数"页加上一项时（992+）：

- 这一项排到它所属分组的末尾。应用按 `hashSchema` 里同一个分组的其他项的 `key` 来找主页上对应的那一块，所以 `hashSchema` 和 `hashToUI` 的分组方式要一致。
- 主页上还没有这个分组的任何一项时，在列表末尾新起一块，标题取自 `hashSchema` 里的这个分组。
- 在 `hashSchema` 里不属于任何分组的项，排在列表末尾，自成一块。
- 保存后重新打开面板，位置以 `hashToUI` 的返回为准。

资源自己的参数和解析器自己的参数，建议各放一个分组、用标题区分。哪些参数属于哪一类由脚本决定，Quantumult X 不区分。

### 4.3 Control 控件

通用字段：

```ts
{
  type: "switch" | "select" | "text" | "tags" | "info",
  key: string,            // hash 参数名；info 没有 key
  label: string,          // cell 主标题
  description?: string,   // 这一项的说明（992+ 显示在行内、名称的下面）
  value?: any             // hashToUI 中必须带；hashSchema 中可选（991+，添加时的初值）
}
```

> 同一个 `key` 只应出现一次。**991+**：出现多次时只显示第一个，保存的也是第一个的值。旧版本在两项类型不同时可能出错。资源自己的参数和解析器自己的参数共用一个 `#`，建议给其中一类加前缀来避免撞名。


## 5. 五种控件类型

### 5.1 `switch`

二态开关。

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `onValue` | string | 是 | 开启时写入 hash 的值 |
| `offValue` | string | 是 | 关闭时写入 hash 的值 |
| `value` | bool | hashToUI 时必填 | `true` = on，`false` = off |

序列化语义由作者在 `uiToHash` 中决定：入参里这一项是 `true` 或 `false`。用户把某一项从面板里删掉后，它不会出现在入参里。

示例：

```js
{
  type: "switch", key: "cert", label: "TLS 证书验证",
  onValue: "1", offValue: "-1", value: true
}
```

### 5.2 `select`

多档枚举（任意档数）。

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `options` | `{label, value}[]` | 是 | 选项列表，至少 2 项 |
| `value` | string | hashToUI 时必填 | 当前选中项的 value（必须出现在 options 中） |

示例：

```js
{
  type: "select", key: "emoji", label: "Emoji 旗帜",
  description: "添加/删除节点名地区旗帜",
  options: [
    { label: "添加",     value: "1"  },
    { label: "国行设备", value: "2"  },
    { label: "删除",     value: "-1" }
  ],
  value: "1"
}
```

### 5.3 `text`

任意单行字符串。键值映射 / 复合结构 / base64 / 正则 等"由作者在 `description` 中说明语法"的场景，统一用 `text`。

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `placeholder` | string | 否 | 编辑页的占位符 |
| `keyboard` | `"default" \| "url" \| "numeric"` | 否 | 输入键盘类型，默认 `"default"` |
| `value` | string | hashToUI 时必填 | 当前值 |

示例：

```js
{
  type: "text", key: "regex", label: "正则保留",
  description: "对节点完整信息进行正则匹配，仅保留命中的节点",
  placeholder: "如：iplc",
  value: "iplc"
}
```

### 5.4 `tags`

`+` 分隔的多值数组。

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `placeholder` | string | 否 | 添加新值时输入页的占位符 |
| `value` | string[] | hashToUI 时必填 | 当前值数组 |

> 序列化由作者在 `uiToHash` 中处理。常见做法：`values.in.join("+")`。

示例：

```js
{
  type: "tags", key: "in", label: "保留节点",
  description: "按节点名关键字保留，每行一个关键字",
  placeholder: "如：香港",
  value: ["香港", "台湾"]
}
```

### 5.5 `info`（991+）

只读的一行：左边是 `label`，右边是 `value`。用来显示资源的名称、作者、版本、主页这类信息。

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `label` | string | `label` 和 `value` 至少有一个 | 左侧标题 |
| `value` | string | 同上 | 右侧文字，单行显示 |
| `description` | string | 否 | 这一行的说明（992+ 显示在行内、名称的下面，其中的网址可以点开，见下） |

- 没有 `key`，不能编辑，不能删除，不会出现在 `uiToHash` 的入参里，也不会出现在"添加参数"页。
- 只在 `hashToUI` 的返回值里有意义。
- 旧版本不认识这个类型，会把这一项丢掉，其余项不受影响。

**992+**：只读行的 `description` 里，以 `http://` 或 `https://` 开头的地址显示成链接，点按用系统默认浏览器打开，长按可以拷贝。规则：

- 地址到空格、非 ASCII 字符（比如中文、全角标点）或 `<` `>` `"` `` ` `` `|` 为止，末尾的句号、逗号、括号不算在内。地址自己带的成对括号会保留。地址前面可以紧跟着中文。
- 没有写协议的域名（`example.com`）和其他协议的地址不会变成链接。
- 右侧的 `value` 不识别链接。主页这类地址请写在 `description` 里。
- 只有只读行这样做。可以编辑的控件，说明里的地址仍然是普通文字，因为点这一行是用来编辑的。想给某个参数配一个可以点开的链接，在同一个分组里加一行 `info`。

示例：

```js
{ type: "info", label: "作者", value: "Someone" }
{ type: "info", label: "主页", description: "https://example.com/module" }
```


## 6. 未识别参数透传

用户可能在主 URL 输入框手写了作者**不认识**的参数。helper 必须保证这些参数在编辑过程中**不丢失**。

约定：

- `hashToUI(hash)` 返回值的 `unknown` 字段携带未识别参数的原始字符串（如 `"customParam=foo&debug=true"`）
- `uiToHash(values)` 入参中的 `values.__unknown` 包含同一字符串
- `uiToHash` 由作者负责把 `values.__unknown` 拼接到返回的 hash 字符串中（位置自定，建议放末尾）

这一条对资源自己的参数同样重要：旧版本的面板读不到资源内容，认不出这些参数，靠透传才不会在一次保存里把它们丢掉。


## 7. 三个函数必须自包含

三个函数将被独立运行——脚本中其它顶层定义的变量、函数、模块在调用时**都不可见**。规则：

- 三个函数体内**不能**引用外部全局变量、外部全局函数、闭包变量
- 所有 helper 必须**定义在函数体内部**
- 三个 `$parser` 函数之间相互调用是 OK 的
- 三个函数要写成 `function (...) { ... }` 的形式（native 取的是函数的源码文本，箭头函数和 `bind` 过的函数取不到）

**反例**（会在调用时抛 ReferenceError）：

```js
function _myHelper() { return [...]; }   // 顶层定义，提取时不会被带过来

$parser.hashSchema = function () {
  return { sections: [{ items: [
    { type: "select", options: _myHelper() }   // ❌ ReferenceError
  ] }] };
};
```

**正例**：

```js
$parser.hashSchema = function () {
  function _myHelper() { return [...]; }   // ✅ 嵌套定义，自包含

  return { sections: [{ items: [
    { type: "select", options: _myHelper() }
  ] }] };
};
```

> 主流程可以反过来调用这三个函数（它们在同一个脚本里）。读取资源声明的代码写在 `hashSchema` 里，主流程调用 `$parser.hashSchema()` 取结果，就不用把同一段逻辑写两遍。[§10.2](#102-资源自身的参数991) 的样板就是这么做的。


## 8. 资源自身的参数（991+）

有些资源会声明自己的参数，让使用者按需调整。从 991 起，面板可以把这些参数和解析器自己的参数放在一起让用户填。**资源怎么声明参数、值怎么替换进去、在 `#` 里叫什么名字，全部由解析器决定**，Quantumult X 不规定也不解析。

### 8.1 面板里：`$resource.content`

三个函数运行时，`$resource.content` 是这个资源**上一次下载到的、交给解析器之前的原始内容**。作者据此在 `hashSchema` / `hashToUI` 里生成资源自己的控件。

以下情况是空串，按没有资源参数处理即可：

- `[server_remote]`、`[filter_remote]` 里的资源，在 991 和 992 上（这两个版本只有重写资源保留原始内容，**993+** 三类都保留）；
- **993+**：节点或分流资源的原始内容超过 1 MB（按 UTF-8 字节算）。内容这么大时，只为了显示信息而去解析它太慢，不合适，所以不传原始内容，也不会给出截断的内容；
- 资源没有开启资源解析器；
- 资源还没有成功更新过（包括刚升级到 991、还没更新过的资源，和正在新增的资源）；
- 用户在编辑页把 `#` 之前的地址改了；
- 旧版本。

本地文件形式的资源和远程资源一样处理：开启了解析器并且更新过，就有原始内容，内容是上一次更新时文件里的文字。

节点和分流资源的原始内容（**993+**）只供面板使用，例如：按内容决定显示哪些参数，用只读行 `info` 显示节点数量、协议分布，或规则集开头注释里的作者、更新时间、链接。需要知道的三点：

- 三个函数只在面板打开时运行一次，运行完面板才出现，所以只做必要的扫描。
- 用户在面板里改了值，不会再调用 `hashToUI`。像"应用筛选后预计保留多少个节点"这样的数字，反映的是上次保存的 `#`，保存后重新打开面板才会更新。
- 保留的只有一份，是最近一次交给解析器的那份。它是用哪个 UA 取到的没有记录。
- 内容就是主流程里收到的那份 `$resource.content`，没有经过任何处理。节点订阅如果是 Base64 的，这里也是 Base64，需要自己解码。

### 8.2 保存时：立即重新解析

用户在面板里保存后，新的 `#` 写回编辑页的文本框；用户再保存编辑页时，如果只有 `#` 之后的部分变了，Quantumult X 会用**同一份原始内容**把解析器的主流程再跑一次，结果立即生效，不重新下载。这一次运行里：

| `$resource` 字段 | 内容 |
|---|---|
| `link` | 新的 URL |
| `content` | 资源保留的那份原始内容，和面板里读到的是同一份 |
| `tag` | 要保存的标签 |
| `type` | `"rewrite"` |
| `user_agent` | 空。如果这次返回了 `retry.user_agent`，会用同一份内容、带上这个 UA 再运行一次，取第二次的结果，不会真的重新下载 |
| `headers` / `url` | 没有（见 [§9](#9-resource-的新增字段991)） |

结果的处理：

- 返回 `error`：保存被拒绝，错误文字显示给用户，资源保持原样。**参数值不合法时请返回 `error`。**
- 输出里有 Quantumult X 不认识的行：保存被拒绝，并显示那一行。
- 输出里一条重写都没有：按"内容无效"拒绝。如果资源的规则可能被参数全部关掉，请输出规则的禁用形式，而不是把它们变成注释或删掉。禁用形式是把规则里的 `url` 写成 `-url`，例如 `^https://example.com/ad -url reject`：这条规则会被保留、显示为关闭，不生效。
- 主流程里的 `$notify` 和平时更新资源时一样会发出通知。

资源没有原始内容时（见 8.1 的几种情况），保存和以前一样：只替换配置行，等资源下次更新后生效。

本节只适用于重写资源。节点和分流资源保存时不做本地重新解析：地址（包括 `#` 之后的部分）或解析器开关有变化时，配置行替换后 Quantumult X 立即重新下载并更新这个资源，新的结果和新的原始内容一起到位。节点资源一直如此；分流资源从 **993+** 起如此，停用的分流资源除外，它等到启用后的下一次更新。

### 8.3 值存在哪里

只存在资源 URL 的 `#` 之后，和解析器自己的参数在一起。所以它会跟着配置文件备份、同步和分享；别的设备、旧版本拿到同一个 URL，交给同一个解析器，得到同样的结果。


### 8.4 给已有解析器加上这项功能：要做的事

1. 在 `hashSchema` 里读 `$resource.content`，识别资源声明的参数，生成一组控件（建议带 `value` 作为默认值）。读声明的代码写在函数体内部（[§7](#7-三个函数必须自包含)）。
2. 在 `hashToUI` 里把这些控件始终返回：`#` 里有值就用它，没有就用默认值。解析器自己的参数照旧只返回 `#` 里已有的。可以顺带返回几行 `info`。资源自己的参数放进单独的一个分组并给它一个 `title`，和解析器自己的参数分开（992+ 主页上一个分组是一整块，上方是这个标题）。
3. 在 `uiToHash` 里把这些参数写回 `#`：键名和解析器自己的参数分开（例如加前缀），值做 URL 编码；不认识的参数照旧透传。
4. 在主流程里，转换之前先按 `#` 里的值（没有就按默认值）完成替换。可以调用 `$parser.hashSchema()` 取声明，避免写两遍。
5. 值不合法、或者资源里有没声明的参数时，返回 `$done({ error: "..." })`。
6. 拿到空的 `$resource.content` 时一切照旧，旧版本和没有原始内容的资源都走这条路。
7. 用 [§12](#12-自测) 的方法跑一遍：三个函数能脱离脚本单独运行，`uiToHash` 的结果里没有逗号、空格和换行，主流程在新旧两种 `#` 下都给出预期的内容。


## 9. `$resource` 的新增字段（991+）

和面板无关，是解析器主流程里多出来的两个字段。资源**刚刚经 HTTP 下载**时才有：

| 字段 | 内容 |
|---|---|
| `$resource.headers` | 响应头，对象；**名字一律小写**，值是字符串 |
| `$resource.url` | 内容最终来自的 URL（重定向之后）。不带 `#` 部分，参数只在 `$resource.link` 里 |

以下情况没有这两个字段：资源来自本地文件或 iCloud；[§8.2](#82-保存时立即重新解析) 的重新解析；面板的三个函数；旧版本。**读之前请先判断**，否则保存时会因为脚本抛异常而被拒绝：

```js
var headers = $resource.headers || {};
var userInfo = headers["subscription-userinfo"];
```

没有状态码字段：响应不是 200 时下载直接失败，解析器不会被调用。重试次数也不需要：最多重试一次，`$resource.user_agent` 非空就表示这一次是重试。


## 10. 完整样板 JS

### 10.1 解析器自己的参数

> 以下样板基于 [KOP-XIAO/QuantumultX 资源解析器](https://raw.githubusercontent.com/KOP-XIAO/QuantumultX/master/Scripts/resource-parser.js)（©𝐒𝐡𝐚𝐰𝐧）的参数集编写，覆盖其主要 hash 参数。其他解析器作者请将以下代码 **copy-paste 到脚本最前面**，按需增删字段、调整 label 与 description。

```js
// ==== Parser Helper UI ====
var $parser = $parser || {};

// schema：作者声明的全部参数（不带 value）
$parser.hashSchema = function () {
  // helper 必须定义在函数体内部 —— 协议要求三个函数自包含
  function _emojiOptions() {
    return [
      { label: "添加",     value: "1"  },
      { label: "国行设备", value: "2"  },
      { label: "删除",     value: "-1" }
    ];
  }
  function _ptnOptions() {
    return [
      { label: "原样",         value: ""  },
      { label: "🅰 字母方块",   value: "1" },
      { label: "🄰 字母方块（实）", value: "2" },
      { label: "𝐀 加粗",        value: "3" },
      { label: "𝗮 加粗小写",    value: "4" },
      { label: "𝔸 双线",        value: "5" },
      { label: "𝕒 双线小写",    value: "6" },
      { label: "ᵃ 上标",        value: "7" },
      { label: "ᴬ 大写上标",    value: "8" }
    ];
  }
  function _nptOptions() {
    return [
      { label: "原样",         value: ""  },
      { label: "①",            value: "1" },
      { label: "❶",            value: "2" },
      { label: "⓵",            value: "3" },
      { label: "𝟙",            value: "4" },
      { label: "¹",            value: "5" },
      { label: "₁",            value: "6" },
      { label: "𝟏",            value: "7" },
      { label: "𝟷",            value: "8" }
    ];
  }

  return {
    version: 1,
    sections: [
      {
        type: "group",
        title: "节点筛选",
        items: [
          { type: "tags",   key: "in",     label: "保留（in）",
            description: "按节点名关键字保留。每行一个关键字表示\"或\"；同行用 . 分隔表示\"与\"。例：另起一行填 香港、台湾 表示含其一即可；同一行填 香港.IPLC 表示同时含香港和 IPLC。",
            placeholder: "如：香港 / 香港.IPLC" },
          { type: "tags",   key: "out",    label: "删除（out）",
            description: "按节点名关键字删除。每行一个关键字表示\"或\"；同行用 . 分隔表示\"与\"。",
            placeholder: "如：BGP / BGP.试用" },
          { type: "text",   key: "regex",  label: "正则保留（regex）",
            description: "对节点完整信息正则匹配", placeholder: "iplc" },
          { type: "text",   key: "regout", label: "正则删除（regout）",
            description: "对节点完整信息正则删除", placeholder: "" }
        ]
      },
      {
        type: "group",
        title: "节点参数",
        items: [
          { type: "select", key: "emoji", label: "Emoji 旗帜",
            description: "添加/删除节点名地区旗帜", options: _emojiOptions() },
          { type: "switch", key: "udp",   label: "UDP Relay",
            onValue: "1", offValue: "-1" },
          { type: "switch", key: "tfo",   label: "Fast Open",
            onValue: "1", offValue: "-1" },
          { type: "switch", key: "cert",  label: "TLS 证书验证",
            description: "默认关闭", onValue: "1", offValue: "-1" },
          { type: "switch", key: "uot",   label: "UDP over TCP（仅 SS/SSR）",
            onValue: "1", offValue: "" },
          { type: "switch", key: "aead",  label: "VMess AEAD",
            description: "关闭 VMess AEAD", onValue: "", offValue: "-1" },
          { type: "text",   key: "alpn",  label: "ALPN",
            description: "over-tls 节点的 ALPN", placeholder: "h2" },
          { type: "text",   key: "host",  label: "Host",
            description: "修改已有 host；增加 host 请加 ☠️ 结尾",
            placeholder: "" },
          { type: "text",   key: "checkurl", label: "Check URL",
            description: "server_check_url 参数",
            placeholder: "http://...", keyboard: "url" }
        ]
      },
      {
        type: "group",
        title: "节点重命名",
        items: [
          { type: "text", key: "rename",  label: "Rename",
            description: "格式：旧名@新名 / 前缀@ / @后缀；多组用 + 连接；删除字段用 ☠️ 结尾",
            placeholder: "香港@HK+@[1X]" },
          { type: "text", key: "rrname",  label: "Reverse Rename",
            description: "在 emoji 之后再次重命名", placeholder: "" },
          { type: "text", key: "replace", label: "正则替换",
            description: "regex1@str1+regex2@str2", placeholder: "" },
          { type: "select", key: "ptn", label: "字母样式（ptn）",
            description: "将节点名英文替换成花式样式",
            options: _ptnOptions() },
          { type: "select", key: "npt", label: "数字样式（npt）",
            description: "将节点名数字替换成花式样式",
            options: _nptOptions() }
        ]
      },
      {
        type: "group",
        title: "Rewrite / Filter",
        description: "仅对 rewrite_remote / filter_remote 生效",
        items: [
          { type: "tags", key: "inhn",  label: "保留主机名（inhn）",
            description: "按主机名关键字保留 rewrite/filter。每行一个关键字（多行之间为\"或\"关系）。",
            placeholder: "如：weibo" },
          { type: "tags", key: "outhn", label: "删除主机名（outhn）",
            description: "按主机名关键字删除 rewrite/filter。每行一个关键字（多行之间为\"或\"关系）。",
            placeholder: "如：tb_price" },
          { type: "text", key: "policy", label: "默认策略组",
            description: "rule-set 生成策略组的名字（默认 Shawn）",
            placeholder: "Shawn" },
          { type: "text", key: "pset",   label: "Policy Set",
            description: "regex1@policy1+regex2@policy2" },
          { type: "select", key: "dst", label: "转换目标（dst）",
            options: [
              { label: "默认（不转换）", value: ""        },
              { label: "Rewrite",        value: "rewrite" },
              { label: "Filter",         value: "filter"  }
            ] },
          { type: "switch", key: "cdn",  label: "GitHub CDN 加速",
            onValue: "1", offValue: "" },
          { type: "select", key: "fcr",  label: "网络接口（fcr）",
            options: [
              { label: "默认",            value: ""  },
              { label: "强制蜂窝数据",    value: "1" },
              { label: "混合接口",        value: "2" },
              { label: "负载均衡",        value: "3" }
            ] },
          { type: "text", key: "via",    label: "via-interface",
            description: "0 = via-interface=%TUN%" }
        ]
      },
      {
        type: "group",
        title: "其他",
        items: [
          { type: "select", key: "ntf",  label: "解析通知",
            options: [
              { label: "默认",          value: "" },
              { label: "关闭",          value: "0"},
              { label: "打开",          value: "1"}
            ] },
          { type: "select", key: "type", label: "强制类型",
            options: [
              { label: "自动",         value: ""           },
              { label: "Nodes",        value: "nodes"      },
              { label: "Rule",         value: "rule"       },
              { label: "Module",       value: "module"     },
              { label: "List",         value: "list"       },
              { label: "Domain Set",   value: "domain-set" }
            ] },
          { type: "switch", key: "info", label: "流量信息",
            onValue: "1", offValue: "" },
          { type: "text",   key: "flow", label: "流量参数",
            description: "格式：到期时间:总流量GB:已用GB（如 2026-12-31:1000:54）",
            placeholder: "2026-12-31:1000:54" },
          { type: "text",   key: "relay", label: "代理链 relay",
            description: "目标策略名，将节点订阅转换为 ip/host 规则" }
        ]
      }
    ]
  };
};

// hashToUI：解析 hash，返回当前已存在参数（带 value）
$parser.hashToUI = function (hash) {
  if (!hash) return { version: 1, sections: [], unknown: "" };

  var schema = $parser.hashSchema();
  var allItems = {};
  schema.sections.forEach(function (g) {
    g.items.forEach(function (it) { allItems[it.key] = it; });
  });

  // 解析 hash
  var pairs = hash.split("&");
  var values = {};
  var unknown = [];
  pairs.forEach(function (p) {
    if (!p) return;
    var eq = p.indexOf("=");
    var k = eq === -1 ? p : p.substring(0, eq);
    var v = eq === -1 ? "" : p.substring(eq + 1);
    if (allItems[k]) {
      values[k] = v;
    } else {
      unknown.push(p);
    }
  });

  // 按 schema 结构组装回 sections，仅保留出现的
  var sections = [];
  schema.sections.forEach(function (g) {
    var items = [];
    g.items.forEach(function (it) {
      if (!(it.key in values)) return;
      var clone = JSON.parse(JSON.stringify(it));
      var raw = values[it.key];
      if (it.type === "switch") {
        clone.value = (raw === it.onValue);
      } else if (it.type === "tags") {
        clone.value = raw.split("+").filter(Boolean);
      } else {
        clone.value = raw;
      }
      items.push(clone);
    });
    if (items.length) {
      sections.push({
        type: "group",
        title: g.title,
        description: g.description,
        items: items
      });
    }
  });

  return {
    version: 1,
    sections: sections,
    unknown: unknown.join("&")
  };
};

// uiToHash：把 values 序列化成 hash 字符串
$parser.uiToHash = function (values) {
  var schema = $parser.hashSchema();
  var allItems = {};
  schema.sections.forEach(function (g) {
    g.items.forEach(function (it) { allItems[it.key] = it; });
  });

  var parts = [];
  Object.keys(values).forEach(function (k) {
    if (k === "__unknown") return;
    var meta = allItems[k];
    if (!meta) return;
    var v = values[k];
    var serialized;
    if (meta.type === "switch") {
      serialized = v ? meta.onValue : meta.offValue;
    } else if (meta.type === "tags") {
      serialized = (v || []).join("+");
    } else {
      serialized = String(v);
    }
    parts.push(k + "=" + serialized);
  });

  if (values.__unknown) parts.push(values.__unknown);
  return parts.join("&");
};
```

### 10.2 资源自身的参数（991+）

完整可运行的例子在仓库的 [`resource-parser.js`](https://github.com/crossutility/Quantumult-X/blob/master/resource-parser.js) 里，下面是其中的三个函数和主流程里处理重写资源的部分。

这个例子自己约定了一种声明写法，只是为了演示，**不是 Quantumult X 的规定**：

```
#!name=Example module
#!desc=Blocks two requests of example.com
#!author=Someone
#!arg switch Tracking = true
#!arg text Host = api.example.com
#!arg select Action = reject-200 | reject | reject-img
hostname = {{{Host}}}
^https://{{{Host}}}/ad url {{{Action}}}
{{{Tracking}}}^https://{{{Host}}}/track url reject
```

- `#!arg <类型> <名字> = <默认值>` 声明一个参数；`{{{名字}}}` 是值要放进去的位置。
- 开关打开时放空串，关闭时放 `#`，把所在的那一行变成注释。
- 值在 URL 里写成 `#arg.Tracking=false&arg.Host=cdn.example.com`，前缀 `arg.` 用来和解析器自己的参数分开。
- 等于默认值的项不写进 `#`，这是这个例子的选择。

三个函数：

```js
var $parser = $parser || {};

// Every parameter the panel can offer, without the values of a particular URL.
$parser.hashSchema = function () {
    var resource = (typeof $resource === "undefined" || !$resource) ? {} : $resource;
    var content = typeof resource.content === "string" ? resource.content : "";
    var sections = [];

    // The parameters the resource declares. The "value" of an item is where it starts when the user adds it.
    var items = [];
    if (String(resource.type || "").toLowerCase() === "rewrite") {
        content.split(/\r?\n/).forEach(function (line) {
            var declared = /^#!arg\s+(switch|text|select)\s+([A-Za-z0-9_-]+)\s*=\s*(.*)$/.exec(line.trim());
            if (!declared) {
                return;
            }

            var type = declared[1];
            var name = declared[2];
            var rest = declared[3].trim();
            if (type === "switch") {
                items.push({ type: "switch", key: "arg." + name, label: name, onValue: "true", offValue: "false", value: rest !== "false" });
            } else if (type === "select") {
                var options = rest.split("|").map(function (option) { return option.trim(); }).filter(Boolean);
                if (options.length >= 2) {
                    items.push({
                        type: "select", key: "arg." + name, label: name, value: options[0],
                        options: options.map(function (option) { return { label: option, value: option }; })
                    });
                }
            } else {
                items.push({ type: "text", key: "arg." + name, label: name, value: rest, placeholder: rest });
            }
        });
    }
    if (items.length !== 0) {
        sections.push({ type: "group", title: "Module", items: items });
    }

    // The parser's own parameters would be listed here, as before.

    return { version: 2, sections: sections };
};

// What the panel shows for the part after "#" (without the "#"; it may be empty).
$parser.hashToUI = function (hash) {
    var resource = (typeof $resource === "undefined" || !$resource) ? {} : $resource;
    var rewrite = String(resource.type || "").toLowerCase() === "rewrite";
    var content = (rewrite && typeof resource.content === "string") ? resource.content : "";
    var schema = $parser.hashSchema();

    var known = {};
    schema.sections.forEach(function (group) {
        group.items.forEach(function (item) { known[item.key] = item; });
    });

    // What the URL has. Everything this parser does not know is kept as it is and handed back in uiToHash().
    var given = {};
    var unknown = [];
    (hash || "").split("&").forEach(function (pair) {
        if (!pair) {
            return;
        }

        var equalSign = pair.indexOf("=");
        var key = equalSign === -1 ? pair : pair.substring(0, equalSign);
        if (known[key] && !(key in given)) {
            try {
                given[key] = decodeURIComponent(equalSign === -1 ? "" : pair.substring(equalSign + 1));
            } catch (error) {
                unknown.push(pair);
            }
        } else {
            unknown.push(pair);
        }
    });

    var sections = [];

    // Who made the resource: rows that are shown and not edited. Older versions leave them out.
    var information = [];
    [["name", "Name"], ["desc", "Description"], ["author", "Author"], ["homepage", "Homepage"]].forEach(function (field) {
        var found = new RegExp("^#!" + field[0] + "\\s*=\\s*(.+)$", "m").exec(content);
        if (found) {
            // An address goes into the description: from build 992 on, an http(s) address in a read-only row's
            // description is a link to tap.
            var text = found[1].trim();
            information.push(field[0] === "homepage" ? { type: "info", label: field[1], description: text }
                                                     : { type: "info", label: field[1], value: text });
        }
    });
    if (information.length !== 0) {
        sections.push({ type: "group", title: "About", items: information });
    }

    // The resource's parameters are always listed, with the declared value when the URL has none, so that the user sees
    // them all at once. (An item of the parser's own would be listed only when the URL has it.)
    schema.sections.forEach(function (group) {
        var items = group.items.map(function (item) {
            var shown = JSON.parse(JSON.stringify(item));
            if (item.key in given) {
                if (item.type === "switch") {
                    shown.value = given[item.key] === item.onValue;
                } else if (item.type === "select") {
                    // A value that is not among the options any more gives way to the default.
                    var offered = item.options.some(function (option) { return option.value === given[item.key]; });
                    shown.value = offered ? given[item.key] : item.value;
                } else {
                    shown.value = given[item.key];
                }
            }
            return shown;
        });
        sections.push({ type: "group", title: group.title, items: items });
    });

    return { version: 2, sections: sections, unknown: unknown.join("&") };
};

// The part after "#" for what the panel holds now.
$parser.uiToHash = function (values) {
    var schema = $parser.hashSchema();
    var known = {};
    schema.sections.forEach(function (group) {
        group.items.forEach(function (item) { known[item.key] = item; });
    });

    var parts = [];
    Object.keys(values).forEach(function (key) {
        var item = known[key];
        if (key === "__unknown" || !item) {
            return;
        }

        // A value that is the declared one is left out: the URL stays short. This is a choice, not a rule.
        var value = values[key];
        if (item.type === "switch") {
            if (Boolean(value) !== item.value) {
                parts.push(key + "=" + (value ? item.onValue : item.offValue));
            }
        } else if (String(value) !== item.value) {
            // Encoded: a comma, a space or a line break cannot stand in the URL of a resource.
            parts.push(key + "=" + encodeURIComponent(String(value)));
        }
    });

    if (typeof values.__unknown === "string" && values.__unknown) {
        parts.push(values.__unknown);
    }

    return parts.join("&");
};
```

主流程（重写资源的部分）。声明只在 `hashSchema` 里读一遍，主流程调用它取结果：

```js
var resourceType = String($resource.type || "").toLowerCase();

if (resourceType === "rewrite") {
    // The values: what the URL gives after "#", otherwise what the resource declares.
    var given = {};
    var numberSign = String($resource.link || "").indexOf("#");
    if (numberSign !== -1) {
        $resource.link.substring(numberSign + 1).split("&").forEach(function (pair) {
            var equalSign = pair.indexOf("=");
            if (equalSign > 0) {
                try {
                    given[pair.substring(0, equalSign)] = decodeURIComponent(pair.substring(equalSign + 1));
                } catch (error) {
                }
            }
        });
    }

    // The same reading of the declarations as the panel's, so the two cannot disagree.
    var parsed = String($resource.content || "");
    var broken = null;
    $parser.hashSchema().sections.forEach(function (group) {
        group.items.forEach(function (item) {
            if (item.key.indexOf("arg.") !== 0) {
                return;
            }

            var text;
            if (item.type === "switch") {
                var on = (item.key in given) ? given[item.key] === item.onValue : item.value;
                text = on ? "" : "#";
            } else if (item.type === "select") {
                var offered = item.options.some(function (option) { return option.value === given[item.key]; });
                text = offered ? given[item.key] : item.value;
            } else {
                text = (item.key in given) ? given[item.key] : item.value;
            }
            // A value takes the place of a few characters in one line and must not bring lines of its own.
            if (/[\r\n\u0085\u2028\u2029]/.test(text)) {
                broken = item.label;
                return;
            }
            parsed = parsed.split("{{{" + item.key.substring(4) + "}}}").join(text);
        });
    });

    var left = /\{\{\{[^}]*\}\}\}/.exec(parsed);
    if (broken) {
        // An error is shown to the user; at a save in the panel it refuses the save.
        $done({ error: "Parameter " + broken + " must be a single line." });
    } else if (left) {
        $done({ error: "Parameter " + left[0] + " is not declared." });
    } else {
        // A result without any rewrite is "Invalid content" for Quantumult X. A resource whose every rule can be switched
        // off should put out the rules in their disabled form rather than as comments.
        $done({ content: parsed });
    }
}
```


## 11. 协议演进与兼容

- v1：`version: 1`，build 918 起。v2：`version: 2`，build 991 起。build 992 起面板主页按分组显示，说明写在行内，协议本身没有变化。
- native 不检查 `version`；不认识的控件类型逐项丢弃，其余照常显示。所以 v2 的返回值交给旧版本是安全的。
- 旧脚本（无 `$parser`）继续用纯文本编辑，不受影响；v1 的脚本在 991 上的表现不变。

新脚本在旧版本上、旧脚本在新版本上各是什么表现：

| | 918–990 | 991+ |
|---|---|---|
| 三个函数里的 `$resource.content` | 空串 | 资源的原始内容（见 [§8.1](#81-面板里resourcecontent)） |
| `hashToUI` 返回 hash 里没有的项 | 照常显示；hash 为空时还会同时弹出"添加参数"页 | 照常显示 |
| `hashSchema` 的项带 `value` | 忽略 | 添加时的初值 |
| `info` | 丢弃 | 只读行 |
| 同一个 `key` 出现两次 | 两项共用一个 cell，类型不同时可能出错 | 只显示第一个 |
| `hashToUI` 没有返回带 `sections` 数组的对象 | 空面板，保存会把 `#` 清空 | 提示"内容无效"，不能保存 |
| `uiToHash` 的结果里有逗号、空格、换行 | 不检查，保存后被截断或保存失败 | 面板提示"内容无效" |
| 只改 `#` 后保存 | 等资源下次更新后生效 | 有原始内容的重写资源立即生效 |
| 节点、分流资源在三个函数里的 `$resource.content` | 空串 | 991、992 空串；**993+** 原始内容（不超过 1 MB） |
| 分流资源改了地址或解析器开关后保存 | 等资源下次更新后生效 | 991、992 同左；**993+** 立即更新 |
| `$resource.headers` / `$resource.url` | 没有 | 经 HTTP 下载时有 |
| 面板主页上的分组 | 每一项各自一块，不显示分组标题 | 991 同左；**992+** 一个分组一整块，上方是标题 |
| 一项的 `description` | 显示在这一项的下方 | 991 同左；**992+** 显示在行内、名称的下面 |
| 只读行的 `description` 里的网址 | 普通文字 | 991 同左；**992+** 显示成链接，点按用默认浏览器打开 |


## 12. 自测

不用装应用也能检查大部分问题。下面这段代码按 native 的方式运行解析器，可以放在任何 JavaScript 环境里执行（Node、浏览器控制台都行）。`parserSource` 是解析器脚本的全文。

```js
// Runs a resource parser the way Quantumult X does, in any JavaScript environment.
// parserSource is the whole text of the parser script.

var ENVIRONMENT = { version: "iOS 18.0 v1.10.0-build991" };

// The parse itself: the whole script runs once and what it hands to $done() is the result.
function runParser(parserSource, resource) {
    var body = "var __result;\n" +
               "var $done = function (result) { __result = result; return result; };\n" +
               "var $notify = function () {};\n" +
               "var console = { log: function () {} };\n" +
               parserSource + "\n" +
               "return { parser: (typeof $parser === 'object' ? $parser : null), result: __result };";
    return new Function("$resource", "$environment", "$parser", body)(resource, ENVIRONMENT, undefined);
}

// The panel: the app runs the whole script once with empty content and an empty $parser object, takes the source
// text of the three functions, and from then on runs these three alone. Nothing else of the script exists for them.
function loadPanel(parserSource, resource) {
    var emptied = { link: resource.link, content: "", tag: resource.tag, info: "", type: resource.type };
    var body = "var $done = function (result) { return result; };\n" +
               "var $notify = function () {};\n" +
               "var console = { log: function () {} };\n" +
               parserSource + "\n" +
               "return $parser;";
    var whole = new Function("$resource", "$environment", "$parser", body)(emptied, ENVIRONMENT, {});

    var alone = "var $parser = {};\n";
    ["hashSchema", "hashToUI", "uiToHash"].forEach(function (name) {
        var source = (whole && typeof whole[name] === "function") ? whole[name].toString() : "";
        if (source.trim().indexOf("function") !== 0) {
            throw new Error("$parser." + name + " is missing or is not written as function (...) { ... }");
        }
        alone += "$parser." + name + " = " + source + ";\n";
    });
    alone += "return $parser;";

    var noop = function () {};
    return new Function("$resource", "$environment", "$notify", "console", "$done", alone)(
        { link: resource.link, content: resource.content || "", tag: resource.tag || "", info: "", type: resource.type || "" },
        ENVIRONMENT, noop, { log: noop }, function (result) { return result; });
}
```

用法：

```js
var moduleText = "...";   // 一份带参数声明的资源原文
var resource = { link: "https://example.com/m.conf#arg.Host=cdn.example.com", content: moduleText, tag: "Tag", type: "rewrite" };

// 面板：三个函数脱离脚本单独运行。引用了函数体外的东西会在这里抛 ReferenceError，和在应用里一样。
var panel = loadPanel(parserSource, resource);
console.log(JSON.stringify(panel.hashSchema(), null, 2));
console.log(JSON.stringify(panel.hashToUI("arg.Host=cdn.example.com"), null, 2));
console.log(panel.uiToHash({ "arg.Host": "a,b c", "__unknown": "in=x" }));   // 结果里不应有逗号和空格

// 主流程：$done() 收到的就是结果，{ content } 或 { error }。
console.log(runParser(parserSource, { link: resource.link, content: moduleText, tag: "Tag", info: "", type: "rewrite", user_agent: "" }).result);
```

这段代码和应用的差别：

- 应用里只有 `$resource`、`$environment`、`$notify`、`console.log`、`$done` 和 JavaScript 本身的内置对象，没有网络、文件和定时器。测试环境自带的全局对象（比如 Node 的 `require`）在应用里不存在。
- `uiToHash` 的入参在应用里由面板给出：开关是布尔值，`tags` 是字符串数组，其余是字符串；被用户删掉的项不在其中。
- 输出的内容是否能被 Quantumult X 接受（每一行是不是合法的重写、分流或 `hostname`），要在应用里更新一次资源才能确认。


---

**版本**：v2，2026-12-30（v1：2026-04-28）
