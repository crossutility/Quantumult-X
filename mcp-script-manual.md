# Quantumult X Script Manual

How a JavaScript file is run by Quantumult X: which kinds of script there are, what each one is given, what it has to hand back, and the objects a script can use. The configuration format itself is explained in the comments of the sample configuration, which the MCP tool `get_manual` gives.

Go by this page and by the sample scripts that come with it, not by what is written for other apps: the objects have other names there, and a script made for another app does not run here unchanged.

## Basics

- A script is named by a line of the configuration: a rewrite (`[rewrite_local]` or a resource of `[rewrite_remote]`), a task (`[task_local]`), an HTTP backend (`[http_backend]`), or the `resource_parser_url` and the `geo_location_checker` of `[general]`.
- The line names the script by a file name or by a URL. A file is looked for in the `Scripts` folder of Quantumult X: the one in iCloud Drive or the one on the device, whichever the app is set to use. A script named by an `http(s)` URL is downloaded and kept by the app.
- What follows a `#` in the URL of a script is never sent to the server. It is given to the script: `$environment.sourcePath` is the whole path, and `$environment.variables` holds the `key=value` pairs after the `#` as strings (`...sample.js#timeout=10&mode=a` gives `{"timeout": "10", "mode": "a"}`).
- Every run starts a script from its first line with nothing left of an earlier run. What has to be kept goes into `$prefs` or `$iCloud`.
- **Every script must call `$done(...)` when it has finished**, also after an error, and also a task that returns nothing: `$done()`. Only the first call counts. A script that is waiting for `$task.fetch` or `setTimeout` calls `$done` from inside the callback, not before. (The resource parser and the location checker follow other rules: see "Other scripts".)
- A script is run inside a function, so `await` cannot be used at its top level. Use `.then(...)`, or wrap the code, with a `try` around what may fail so that `$done` is always reached: `(async () => { try { const response = await $task.fetch(request); } catch (error) { console.log(error.error); } $done(); })();`
- The built-in objects all begin with `$`.

## Rewrite scripts

A rewrite line is `pattern url type script`. The pattern is a regular expression matched against the whole URL of the request. An HTTPS request is only seen when MitM is on and the host is among the MitM hostnames: the `hostname` of `[mitm]`, those a rewrite resource brings, and the extra ones of HTTP capture.

All rewrite scripts are given `$request`:

| Field | Value |
| --- | --- |
| `$request.url` | the whole URL |
| `$request.scheme` | `http` or `https` |
| `$request.method` | `GET`, `POST`, ... |
| `$request.path` | path and query, as in the request line |
| `$request.headers` | an object of header names and values |
| `$request.sessionIndex` | a number that is the same for a request and its response; not given to `script-echo-response` |

The scripts of a response are also given `$response`: `$response.statusCode`, `$response.headers`, `$response.sessionIndex`.

The scripts of a body are also given the body in two forms: `body`, a string, and `bodyBytes`, an `ArrayBuffer` with the bytes as they are (`$request.body` and `$request.bodyBytes` for a request body, `$response.body` and `$response.bodyBytes` for a response body). The body is already decompressed. A body script also runs when there is no body (a GET, a 204): `body` and `bodyBytes` are then `undefined`, so look before parsing.

### `script-request-header`

Changes the request before it is sent.

```js
var headers = $request.headers;
headers['X-Example'] = 'value';
$done({path: '/api/v2/list?page=1', headers: headers});
// $done({headers: headers});  only the headers
// $done({});                  nothing changed
```

### `script-request-body`

Changes the body of the request. The script waits for the whole body.

```js
if ($request.body === undefined) {
    $done({});                  // no body: nothing changed
} else {
    var obj = JSON.parse($request.body);
    obj.debug = false;
    $done({body: JSON.stringify(obj)});
}
// $done({bodyBytes: buffer});  a body that is not text
// $done({});                   nothing changed
```

### `script-response-header`

Changes the status line and the headers of the response.

```js
var headers = $response.headers;
headers['Cache-Control'] = 'no-store';
$done({status: 'HTTP/1.1 200 OK', headers: headers});
// $done({headers: headers});
// $done({});                   nothing changed
```

### `script-response-body`

Changes the body of the response. The script waits for the whole body.

```js
if ($response.body === undefined) {
    $done({});                  // no body: nothing changed
} else {
    var obj = JSON.parse($response.body);
    obj.result = 0;
    $done({body: JSON.stringify(obj)});
}
// $done(JSON.stringify(obj));                        the same, as a plain string
// $done({body: text, headers: headers});             headers along with the body
// $done({body: text, headers: headers, status: 'HTTP/1.1 200 OK'});
// $done({});                                         nothing changed
```

For a body that is not text (an image, protobuf, any binary data) read `$response.bodyBytes` and hand back `bodyBytes`:

```js
var bytes = new Uint8Array($response.bodyBytes);
bytes[0] = 0x00;
$done({bodyBytes: bytes.buffer});
```

`bodyBytes` is an `ArrayBuffer`. When the bytes are in a `Uint8Array` that is a view of part of a larger buffer, slice the buffer to the view: `u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength)`.

Rules for every body rewrite:

- `Content-Length` and the encoding headers are set by Quantumult X. Do not change the length, type or encoding fields yourself.
- A `script-response-body` cannot change the headers alone: hand back the body with them.
- A `body` that is handed back unchanged is passed on with its original bytes.
- `body` must be a string and `bodyBytes` an `ArrayBuffer`.

### `script-echo-response`

Answers the request by itself: the request is not sent to the server.

```js
$done({
    status: 'HTTP/1.1 200 OK',
    headers: {'Content-Type': 'application/json'},  // optional
    body: JSON.stringify({ok: true})                // optional; or bodyBytes
});
```

### `script-analyze-echo-response`

The same as `script-echo-response`, except that the script waits for the body of the request and can read it (`$request.body`, `$request.bodyBytes`).

## Task scripts

```
[task_local]
0 8 * * * daily.js, tag=Daily, enabled=true
event-network network-changed.js
event-interaction node-info.js, tag=Node Info, img-url=text.magnifyingglass.system
```

- A line that begins with a cron expression (5 or 6 fields) runs the script at those times.
- `event-network` runs the script when the network changes.
- `event-interaction` runs the script when the user chooses it from the menu of a server. `$environment.params` is the tag of that server. The script hands back what is shown to the user:

```js
$done({title: 'Title', message: 'Plain text'});
// $done({title: 'Title', htmlMessage: '<p style="text-align: center">HTML</p>'});
```

A task has no `$request` and no `$response`. It ends with `$done()`. The event tasks only run while the Quantumult X Tunnel is running.

## HTTP backend scripts

```
[http_backend]
backend.js, tag=Example, path=^/example/v1/
```

A request to the local HTTP backend whose path matches `path` is given to the script as `$request` (`$request.url`, `$request.path`, `$request.headers`, `$request.body`). The script hands back the response:

```js
$done({
    status: 'HTTP/1.1 200 OK',
    headers: {'Connection': 'Close'},
    body: 'text'            // or bodyBytes
});
```

## Other scripts

These two run in the app, not in the tunnel, and by other rules than the scripts above. The script runs straight through: there is no `$task`, `$prefs`, `$configuration`, `$iCloud` or `setTimeout`, no `$environment.sourcePath` or `$environment.variables` (what follows a `#` does not reach these two), and nothing can be waited for. `$notify` and `console.log` are there. **`$done(...)` has to be the last statement that runs, at the top level of the script**, not inside a function: the value of the script's last statement is its result. Nothing may follow it, and of two calls the last one counts.

- **`geo_location_checker`** (`[general]`): the line names a URL, which has to be `http://`, and a script. Quantumult X requests the URL through the server and gives the answer to the script as `$response` (`statusCode`, `headers`, `body`). The script hands back what is shown: `$done({title, subtitle, ip, description})`.
- **`resource_parser_url`** (`[general]`): the script turns a remote resource into the syntax of Quantumult X. It runs for the resources that have `opt-parser=true`. It is given `$resource.link` (the URL or path of the resource), `$resource.content` (its text), `$resource.type` (`server`, `filter` or `rewrite` for a resource of that section; `uri` for a single server that is added by hand or from a QR code), `$resource.tag`, `$resource.info` (the `subscription-userinfo` header of a server resource), `$resource.user_agent` and `$environment.version`. It hands back `$done({content: text})` or `$done({error: 'description'})`, and may ask once for another download with `$done({content: text, retry: {user_agent: 'Agent/1.0'}})`.

## Objects

### `$done(result)`

Ends the script and hands back its result, as shown for each kind above. (For the resource parser and the location checker, see "Other scripts".)

### `console.log(message)`

Writes one line to the log of the script. It takes one argument and turns it into a string: use `JSON.stringify(object)` for an object.

### `$notify(title, subtitle, message, options)`

Shows a notification, when notifications are allowed for Quantumult X. The title, subtitle and message are strings: a number or an object shows nothing. `options` is optional, an object with any of:

| Option | Value |
| --- | --- |
| `open-url` | a URL that is opened when the notification is tapped |
| `media-url` | the `http(s)` URL of an image that is shown in the notification |
| `update-pasteboard` | a text that is copied to the pasteboard when the notification is tapped |

```js
$notify('Title', 'Subtitle', 'Message', {'open-url': 'https://example.com/', 'media-url': 'https://example.com/picture.png'});
```

### `setTimeout(callback, milliseconds)`

Runs the function after the delay.

### `$prefs`

Values kept between runs, shared by all scripts, and removed when the app is deleted. Keys and values are strings: keep an object as `JSON.stringify(object)`.

| Call | Gives |
| --- | --- |
| `$prefs.valueForKey(key)` | the string, or `undefined` when there is none |
| `$prefs.setValueForKey(value, key)` | `true` or `false`; the value comes first |
| `$prefs.removeValueForKey(key)` | `true` or `false` |
| `$prefs.removeAllValues()` | `true` |

### `$task.fetch(request)`

Makes an HTTP request and gives a Promise.

```js
const request = {
    url: 'https://example.com/api',
    method: 'POST',                                   // optional, GET by default
    headers: {'Content-Type': 'application/json'},    // optional
    body: JSON.stringify({key: 'value'}),             // optional, a string
    // bodyBytes: buffer,                             // instead of body, for a body that is not text
    opts: {                                           // optional
        'redirection': true,        // follow redirects; true by default
        'skip-cert-verify': false,  // false by default
        'auto-cookie': false,       // keep and send cookies automatically; false by default
        'policy': 'direct'          // send through this policy or server tag
    }
};

$task.fetch(request).then(response => {
    // response.statusCode, response.headers, response.body, response.bodyBytes
    console.log(response.body);
    $done();
}, reason => {
    console.log(reason.error);
    $done();
});
```

- `response.body` is a string and `response.bodyBytes` an `ArrayBuffer` of the same body. Both are `undefined` when the answer has no body.
- The `bodyBytes` of a request is an `ArrayBuffer`. When both `body` and `bodyBytes` are given, `bodyBytes` is sent.
- A request with `policy` makes its own connection every time. Use it only where the route matters, such as checking the location of a server.
- For requests one after another, call the next `$task.fetch` inside the `then` of the one before.

### `$configuration.sendMessage(message)`

Asks the running tunnel about its state or changes it. `message` is `{action: 'name', content: value}`. It gives a Promise that always resolves, with `{ret: value}` or `{error: 'description'}`.

| Action | `content` | `ret` |
| --- | --- | --- |
| `get_policy_state` | none | `{"policy": ["policy", "what it selects", ..., "node"]}` for every policy (one that spreads its traffic, `round-robin` or `dest-hash`, has its own name alone) |
| `set_policy_state` | `{"policy": "choice"}` | the new state, as above. Only for `static` policies and the built-in `proxy` |
| `get_customized_policy` | none, a policy name, or an array of names | `{"name": {"type": "static", "candidates": [...]}}` for each policy |
| `get_running_mode` | none | `{"running_mode": "filter"}`, `"all_proxy"` or `"all_direct"` |
| `set_running_mode` | `{"running_mode": "all_proxy"}` | the same object, with the mode as it is now |
| `url_latency_benchmark` | an array of server tags | `{"tag": [tcpMilliseconds, httpMilliseconds]}`; `-1` for a failure |
| `get_server_description` | one server tag | `{"tag": "the server line"}`. Only in an `event-interaction` script |
| `get_traffic_statistics` | none | an array with one object for each name and protocol, in bytes |
| `dns_get_placeholder_ip` | a host name | `{"example.com": "198.18.1.23"}`: the placeholder IP that stands for the host, under its name; `""` for a name that is not valid |
| `dns_update_cache` | `{"host": "a.example", "ips": ["192.168.0.1"], "ttl": 60}` | the record that was taken, under its host. Adds or replaces the A record; a negative `ttl` removes it (`ips` must not be empty then either) |
| `dns_clear_cache` | none | `{}`; clears the DNS cache |

```js
$configuration.sendMessage({action: 'get_policy_state'}).then(result => {
    if (result.error) {
        console.log(result.error);
    } else {
        console.log(JSON.stringify(result.ret));
    }
    $done();
});
```

### `$iCloud`

Reads and writes files in `iCloud Drive / Quantumult X / Data`. A path is relative to that folder (`notes/today.txt`) and cannot lead out of it.

| Call | Gives |
| --- | --- |
| `$iCloud.readFile(path)` | a `Uint8Array`, or `undefined` when the file cannot be read |
| `$iCloud.writeFile(uint8Array, path)` | `true` or `false`; the data comes first |
| `$iCloud.removeFile(path)` | `true` or `false` |

```js
const bytes = new TextEncoder().encode('Hello');
$iCloud.writeFile(bytes, 'notes/today.txt');

const read = $iCloud.readFile('notes/today.txt');
if (read !== undefined) {
    console.log(new TextDecoder().decode(read));
}
$done();
```

### `$environment`

| Field | Value |
| --- | --- |
| `$environment.sourcePath` | the path or URL the script was named by, with what follows `#` |
| `$environment.variables` | the `key=value` pairs after the `#` of a script named by a URL, as an object of strings; empty for a script named by a file name |
| `$environment.params` | for an `event-interaction` script, the tag of the server it was chosen for |
| `$environment.version` | the system and the app, such as `iOS 26.0 v1.10.0-build986` |
| `$environment.executor` | the kind of script that is running: `cron`, `event-network`, `event-interaction`, `rewrite-request-header`, `rewrite-request-body`, `rewrite-response-header`, `rewrite-response-body`, `rewrite-echo-response`, `rewrite-analyze-echo-response` or `http-backend`; `test-purpose` when it is run by hand, from the script editor of the app or through MCP with `run_script` or `run_task` |
| `$environment.executeType` | the same kind as a number, in a string |
| `$environment.ssid` | the name of the Wi-Fi network; absent when there is none |

## Sample scripts

A whole script for each kind, and for each of the objects above, is in the sample scripts. The MCP tool `get_script_manual` gives them together with this manual.
