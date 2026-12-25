/**
 * @fileoverview The sample scripts of Quantumult X in one file.
 *
 * This file is a collection, it is not a script to run as a whole. Every part between
 * two lines of "====" is a complete script of its own: copy the one you need into a
 * file of its own. The comment at the head of a part shows the line of the
 * configuration that runs it.
 *
 * What each kind of script is given, what it hands back with $done, and all the
 * objects a script can use are explained in the script manual. The MCP tool
 * get_script_manual gives it together with this file.
 *
 * Every script must call $done() when it has finished. Only the first call counts.
 * (The last two scripts of this file follow other rules, which are said there.)
 */


// ============================================================================
// Rewrite: script-request-header
//
// [rewrite_local]
// ^https?://example\.com/resource9/ url script-request-header request-header.js
//
// $request.scheme, $request.method, $request.url, $request.path, $request.headers
// ============================================================================

var modifiedHeaders = $request.headers;
modifiedHeaders['Key'] = 'whatever';

var modifiedPath = '/api2/abc?k=v';

$done({path: modifiedPath, headers: modifiedHeaders});
// $done({path: modifiedPath});
// $done({headers: modifiedHeaders});
// $done({}); // Not changed.


// ============================================================================
// Rewrite: script-request-body
//
// [rewrite_local]
// ^https?://example\.com/resource10/ url script-request-body request-body.js
//
// $request.body is the body as a string, $request.bodyBytes as an ArrayBuffer.
// The script also runs for a request without a body (a GET): both are undefined then.
// The Content-Length is set by Quantumult X.
// ============================================================================

if ($request.body === undefined) {
    $done({}); // No body: not changed.
} else {
    var requestObject = JSON.parse($request.body);
    requestObject['debug'] = false;

    $done({body: JSON.stringify(requestObject)});
}


// ============================================================================
// Rewrite: script-response-header
//
// [rewrite_local]
// ^https?://example\.com/resource8/ url script-response-header response-header.js
//
// $request.*, $response.statusCode, $response.headers
// ============================================================================

var modifiedHeaders = $response.headers;
modifiedHeaders['Key'] = 'whatever';

var modifiedStatus = 'HTTP/1.1 200 OK';

$done({status: modifiedStatus, headers: modifiedHeaders});
// $done({headers: modifiedHeaders});
// $done({}); // Not changed.


// ============================================================================
// Rewrite: script-response-body, a body that is text
//
// [rewrite_local]
// ^https?://example\.com/resource6/ url script-response-body response-body.js
//
// $request.*, $response.statusCode, $response.headers, $response.body
//
// The headers can be changed along with the body: $done({body: body, headers: headers}).
// The status as well: $done({body: body, headers: headers, status: 'HTTP/1.1 200 OK'}).
// Only changing the headers is not allowed for script-response-body.
// Please do not change the content length, type and encoding fields of the headers.
// ============================================================================

var body = $response.body;
if (body === undefined) {
    $done({}); // No body (a 204): not changed.
} else {
    var obj = JSON.parse(body);

    obj['result'] = 0;
    body = JSON.stringify(obj);

    console.log(body);

    $done({body: body});
    // $done(body); // The same.
}


// ============================================================================
// Rewrite: script-response-body, a body that is not text (an image, protobuf, ...)
//
// [rewrite_local]
// ^https://example\.com/data\.bin url script-response-body bytes-rewrite.js
//
// $response.bodyBytes is an ArrayBuffer. Hand an ArrayBuffer back as bodyBytes.
// ============================================================================

// 1. Modify the original bytes.
var bytes = new Uint8Array($response.bodyBytes);
bytes[0] = 3;
bytes[7] = 5;

$done({bodyBytes: bytes.buffer});

// 2. Or make a new buffer.
// var buffer = new ArrayBuffer(8);
// var uint8 = new Uint8Array(buffer);
// uint8[0] = 3;
// $done({bodyBytes: buffer});

// 3. Or replace the body with the bytes fetched from another URL.
// $task.fetch({url: 'https://example.com/another.bin'}).then(response => {
//     $done({bodyBytes: response.bodyBytes});
// }, reason => {
//     $done({}); // Not changed.
// });

// If the bytes are in a Uint8Array that is a view of part of a larger buffer, slice the buffer to the view.
// $done({bodyBytes: otherUint8.buffer.slice(otherUint8.byteOffset, otherUint8.byteLength + otherUint8.byteOffset)});


// ============================================================================
// Rewrite: script-echo-response
//
// [rewrite_local]
// ^https?://example\.com/resource7/ url script-echo-response echo-response.js
//
// The request is not sent to the server, the script answers it.
// ============================================================================

var myStatus = 'HTTP/1.1 307 Temporary Redirect';
var myHeaders = {'Location': 'https://example.com'};
var myData = 'Here we go.';

var myResponse = {
    status: myStatus,
    headers: myHeaders, // Optional.
    body: myData // Optional. Or bodyBytes.
};

$done(myResponse);


// ============================================================================
// Rewrite: script-analyze-echo-response
//
// [rewrite_local]
// ^https?://example\.com/resource11/ url script-analyze-echo-response analyze-echo.js
//
// The same as script-echo-response, but the script waits for the body of the
// request: $request.body, $request.bodyBytes (both undefined when there is none).
// ============================================================================

var received = ($request.body !== undefined ? $request.body.length : 0);

$done({
    status: 'HTTP/1.1 200 OK',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({received: received})
});


// ============================================================================
// Task: compose an HTTP request, with params after the "#" of the script URL
//
// [task_local]
// 0 0 * * * https://example.com/sample-task.js#force-timeout=10000&method=POST, tag=Sample, enabled=true
//
// What follows the "#" is never sent to the server. $environment.variables holds
// it: { "force-timeout": "10000", "method": "POST" }
// ============================================================================

var args = $environment.variables;

// End the script by itself after a time, unit: ms.
if (args['force-timeout'] !== undefined) {
    var forceTimeout = args['force-timeout'];
    setTimeout(() => {
        console.log('Force exit for ' + forceTimeout + ' ms timeout.');
        $done();
    }, parseInt(forceTimeout));
}

var method = 'GET';
if (args['method'] !== undefined) {
    method = args['method'];
}

var myRequest = {
    url: 'https://example.com/',
    method: method, // Optional, default GET.
    headers: {'Field': 'test-header-param'}, // Optional.
    body: JSON.stringify({'info': 'abc'}), // Optional. Or bodyBytes, an ArrayBuffer.
    opts: {
        'redirection': true, // Default true.
        'skip-cert-verify': false, // Default false.
        'auto-cookie': false // Default false.
    } // The "opts" is optional.
};

$task.fetch(myRequest).then(response => {
    // response.statusCode, response.headers, response.body, response.bodyBytes
    console.log(response.body);
    $notify('Title', 'Subtitle', response.body); // Success!
    $done();
}, reason => {
    // reason.error
    $notify('Title', 'Subtitle', reason.error); // Error!
    $done();
});


// ============================================================================
// Task: send an HTTP request through a specific policy or server
//
// [task_local]
// 0 8 * * * fetch-policy.js, tag=Sample
//
// A request with the policy option makes its own connection (complete TCP and TLS
// handshake) every time. It is only recommended for special use cases such as
// checking the location of a server.
// ============================================================================

var myRequest = {
    url: 'http://ip-api.com/json',
    opts: {
        policy: 'direct' // A policy name or a server tag.
    }
};

$task.fetch(myRequest).then(response => {
    console.log(response.body);
    $done();
}, reason => {
    $done();
});


// ============================================================================
// Task: event-network, runs when the network changed
//
// [task_local]
// event-network network-changed.js
//
// The event tasks only run while the Quantumult X Tunnel is running.
// ============================================================================

var ssid = $environment.ssid; // Absent when the device is not on Wi-Fi.

$notify('Network changed', '', (ssid !== undefined ? 'Wi-Fi: ' + ssid : 'Not on Wi-Fi'));
$done();


// ============================================================================
// Task: event-interaction, runs when the user chooses it from the menu of a server
//
// [task_local]
// event-interaction geo-location.js, tag=GeoIP, img-url=text.magnifyingglass.system
//
// $environment.params is the tag of the server the script was chosen for.
// The result is shown to the user.
// ============================================================================

var myRequest = {
    url: 'http://ip-api.com/json',
    opts: {
        policy: $environment.params
    }
};

$task.fetch(myRequest).then(response => {
    $done({'title': 'The Title', 'message': response.body});
    // HTML instead of plain text:
    // var content = `<p style="text-align: center; font-family: -apple-system; font-size: large; font-weight: bold">` + response.body + `</p>`;
    // $done({'title': 'The Title', 'htmlMessage': content});
}, reason => {
    $done({'title': 'The Error Title', 'message': reason.error});
});


// ============================================================================
// $prefs: values kept between runs
//
// Keys and values are strings. The values are removed when Quantumult X is deleted.
// ============================================================================

var count = $prefs.valueForKey('run-count'); // undefined when there is none.
count = (count === undefined ? 0 : parseInt(count)) + 1;

$prefs.setValueForKey(String(count), 'run-count'); // The value comes first. Returns true or false.
// $prefs.setValueForKey(JSON.stringify({a: 1}), 'an-object');
// $prefs.removeValueForKey('run-count');
// $prefs.removeAllValues();

console.log('Run ' + count + ' times.');
$done();


// ============================================================================
// $notify: a notification with options
// ============================================================================

$notify('Title', 'Subtitle', 'Message', {
    'open-url': 'https://example.com/', // Opened when the notification is tapped.
    'media-url': 'https://example.com/picture.png', // An image shown in the notification.
    'update-pasteboard': 'The text' // Copied to the pasteboard when the notification is tapped.
});
$done();


// ============================================================================
// $configuration.sendMessage: policies, running mode, URL latency benchmark
//
// The message is {action: 'name', content: value}. The promise always resolves,
// with {ret: value} or {error: 'description'}.
// ============================================================================

// get_policy_state
// Returns {"ret": {"policy1": ["policy1", "thePolicyThatPolicy1Selected", ..., "theLeaf1"], "policy2": [...]}}
var message = {
    action: 'get_policy_state'
};

// set_policy_state
// Only works for the static type policy and the built-in policy named "proxy".
// Returns the updated policy state, like get_policy_state. The related active
// connections will be closed if the "Moderated Policy Mechanism" is turned off, and
// the promise resolves when they are all closed.
// var message = {
//     action: 'set_policy_state',
//     content: {'proxy': 'Node-002', 'cPolicy': 'Node-007'}
// };

// get_customized_policy
// The content is optional: none for all the policies, 'PolicyName' for one,
// ['PolicyName1', 'PolicyName2'] for some.
// var message = {
//     action: 'get_customized_policy',
//     content: 'PolicyName'
// };

// get_running_mode
// Returns {"ret": {"running_mode": "filter"}}
// var message = {
//     action: 'get_running_mode'
// };

// set_running_mode: all_proxy, all_direct or filter.
// var message = {
//     action: 'set_running_mode',
//     content: {'running_mode': 'all_proxy'}
// };

// url_latency_benchmark
// Does the URL latency benchmark for the server tags.
// Returns {"ret": {"Node-001": [31, 126], "Node-002": [23, -1]}}: the TCP handshake
// and the HTTP latency in ms, -1 for a failure.
// var message = {
//     action: 'url_latency_benchmark',
//     content: ['Node-001', 'Node-002', 'Node-003']
// };

// get_server_description (only available for an event-interaction script)
// Returns {"ret": {"TheTag": "socks5=example.com:80, fast-open=false, udp-relay=false, tag=TheTag"}},
// or {"ret": {"TheTag": ""}} if there is no server with the tag.
// var message = {
//     action: 'get_server_description',
//     content: 'TheTag'
// };

$configuration.sendMessage(message).then(resolve => {
    if (resolve.error) {
        console.log(resolve.error);
    }
    if (resolve.ret) {
        console.log(JSON.stringify(resolve.ret));
    }
    $done();
}, reject => {
    // Normally will never happen.
    $done();
});


// ============================================================================
// $configuration.sendMessage: DNS
// ============================================================================

// dns_update_cache
// Inserts (or updates) the DNS A record of the Quantumult X Tunnel DNS module.
// If the ttl is negative, the related cache will be cleared.
var message = {
    action: 'dns_update_cache',
    content: {'host': 'abc.debug', 'ips': ['192.168.0.1'], 'ttl': 60}
};

// dns_get_placeholder_ip
// Gets the reserved IP that stands for the domain inside the tunnel, under its
// name: {"ret": {"example.com": "198.18.1.23"}}. Don't confuse it with the IP of
// a DNS A record, which is the real IP for outbound connections.
// var message = {
//     action: 'dns_get_placeholder_ip',
//     content: 'example.com'
// };

// dns_clear_cache
// Clears all the DNS caches.
// var message = {
//     action: 'dns_clear_cache'
// };

$configuration.sendMessage(message).then(resolve => {
    if (resolve.error) {
        console.log(resolve.error);
    }
    if (resolve.ret) {
        console.log(JSON.stringify(resolve.ret));
    }
    $done();
}, reject => {
    $done();
});


// ============================================================================
// $configuration.sendMessage: traffic statistics, in bytes
// ============================================================================

var message = {
    action: 'get_traffic_statistics'
};

$configuration.sendMessage(message).then(resolve => {
    if (resolve.error) {
        console.log(resolve.error);
    }
    if (resolve.ret) {
        console.log(JSON.stringify(resolve.ret, null, 2));
    }
    $done();
}, reject => {
    $done();
});


// ============================================================================
// $iCloud: read, write and remove a file in iCloud Drive / Quantumult X / Data
//
// $iCloud.writeFile(uint8Array, path), $iCloud.readFile(path), $iCloud.removeFile(path)
// The path is relative to the Data folder and can not lead out of it.
// ============================================================================

var filePath = 'world/birth.txt';
// var filePath = 'birth.txt';

// Write.
var writeUint8Array = new TextEncoder().encode('Hello World 😀 !');
if ($iCloud.writeFile(writeUint8Array, filePath)) {
    console.log('Write OK');
} else {
    console.log('Write NO');
}

// Read.
var readUint8Array = $iCloud.readFile(filePath);
if (readUint8Array === undefined) {
    console.log('Read NO');
} else {
    console.log(new TextDecoder().decode(readUint8Array));
}

// Remove.
// if ($iCloud.removeFile(filePath)) {
//     console.log('Remove OK');
// } else {
//     console.log('Remove NO');
// }

$done();


// ============================================================================
// HTTP backend
//
// [http_backend]
// backend.js, tag=Backend Example, path=^/example/v1/
//
// Visit it through http://127.0.0.1:9999/example/v1/. Only the requests whose path
// matches "path" are given to the script.
//
// $request.url, $request.path, $request.headers, $request.body
// ============================================================================

var myResponse = {
    status: 'HTTP/1.1 200 OK',
    headers: {'Connection': 'Close'},
    body: 'We got you.\n\n' + JSON.stringify($request.headers) // Or bodyBytes.
};

$done(myResponse);


// ============================================================================
// HTTP backend: share the files of iCloud Drive / Quantumult X / Data through HTTP
//
// [http_backend]
// backend-icloud.js, tag=iCloud Files, path=^/icloud-profile/
//
// Another device on the same LAN (such as Quantumult X on Apple TV) downloads
// http://[lan-ip]:[port]/icloud-profile/shared-profile/apple-tv.conf to get the file
// iCloud Drive / Quantumult X / Data / shared-profile / apple-tv.conf
// ============================================================================

var basePath = '/icloud-profile/';
var notFound = {
    status: 'HTTP/1.1 404 Not Found',
    headers: {'Connection': 'Close'}
};

if (!$request.path.startsWith(basePath)) {
    console.log('Illegal request.');
    $done(notFound);
} else {
    var fileUint8Array = $iCloud.readFile($request.path.substr(basePath.length));
    if (fileUint8Array === undefined) {
        console.log('iCloud file does not exist.');
        $done(notFound);
    } else {
        $done({
            status: 'HTTP/1.1 200 OK',
            headers: {'Connection': 'Close'},
            bodyBytes: fileUint8Array.buffer.slice(fileUint8Array.byteOffset, fileUint8Array.byteLength + fileUint8Array.byteOffset)
        });
    }
}


// ============================================================================
// geo_location_checker
//
// [general]
// geo_location_checker = http://ip-api.com/json/?lang=en, geo-location-checker.js
//
// Quantumult X requests the URL (http only) through the server and gives the
// answer to the script: $response.statusCode, $response.headers, $response.body
//
// This script and the resource parser below run in the app, by other rules: no
// $task, $prefs, $configuration, $iCloud or setTimeout, and nothing of what
// follows a "#" ($environment.variables). $done(...) has to be the
// last statement that runs, at the top level of the script, not inside a
// function: the value of the last statement is the result.
// ============================================================================

if ($response.statusCode != 200) {
    $done();
} else {
    var obj = JSON.parse($response.body);
    var title = obj['country'];
    var subtitle = obj['city'] + ' ' + obj['isp'];
    var ip = obj['query'];
    var description = obj['country'] + '\n' + obj['city'] + '\n' + obj['isp'];

    $done({title, subtitle, ip, description});
}


// ============================================================================
// resource_parser_url: turn a resource into the format of Quantumult X
//
// [general]
// resource_parser_url = https://example.com/resource-parser.js
//
// It runs for the resources that have opt-parser=true. $resource, $notify,
// console.log and $environment.version are available: no HTTP request, no
// persistent storage, nothing to wait for. $done(...) has to be the last
// statement that runs, at the top level of the script.
//
// $resource.link: the URL of the resource, or its path if it is local.
// $resource.content: the text of the resource.
// $resource.type: server, filter or rewrite; uri for a single server added by hand or from a QR code.
// $resource.tag: the tag of the resource.
// $resource.info: the "subscription-userinfo" response header of a server resource.
// $resource.user_agent: the User-Agent used for this download; empty on the first attempt.
// ============================================================================

var sampleA = 'shadowsocks=ui-a.example.com:80, method=chacha20, password=pwd, obfs=http, obfs-host=bing.com, obfs-uri=/resource/file, fast-open=false, udp-relay=false, tag=Tag-A';
var sampleB = 'shadowsocks=ui-b.example.com:80, method=chacha20, password=pwd, obfs=http, obfs-host=bing.com, obfs-uri=/resource/file, fast-open=false, udp-relay=false, tag=Tag-B';

var result = {
    content: sampleA + '\n' + sampleB
    // error: 'error description' // Instead of content, when the resource can not be parsed.
};

// Ask for one more download with another User-Agent, then the parser runs again.
// At most 1 retry per resource: a non-empty $resource.user_agent means this run is
// already the retry.
// var inRetry = ($resource.user_agent && $resource.user_agent.length > 0);
// if (!inRetry) {
//     result.retry = {user_agent: 'AnyUserAgent/1.0'};
// }

$done(result);
