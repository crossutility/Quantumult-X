/**
 * @fileoverview Example to parse the resource to the format of Quantumult X.
 *
 * @supported Quantumult X (v1.0.8-build253)
 */


// $resource, $notify(title, subtitle, message)
// HTTP reqeust and persistent storage related APIs are not supported in resource parser.

// $resource.link contains the original URL of the resource or the path if the resource is local.
// $resource.content contains the response(UTF8) from the URL .
// $resource.type is "server", "filter" or "rewrite", the kind of resource the content is parsed for.
// For server related resources of v1.0.10-build277, $resource.info contains the response header of field "subscription-userinfo" from the URL.
// For server related resources of v1.0.10-build277, $resource.tag contains the customized resource tag.

// $done({error : "error description"});
// $done({content : "the modified content"});


// ----------------------------------------------------------------
// User-Agent retry support (Quantumult X v1.5.6-build921)
//
// $resource.user_agent contains the User-Agent used for the current download.
// It is empty on the first attempt (default UA), and equals the retry UA you returned previously when in a retry.
//
// $done({retry: {user_agent: "..."}}) asks native to re-download with the specified UA and parse again.
//
// At most 1 retry per resource: a non-empty $resource.user_agent means you are already in a retry; returning retry again has no effect.
// Older Quantumult X versions ignore the retry field, so it is recommended to return content / error alongside as a fallback.
//
// Priority on new version: retry > content / error. Old versions do not recognize retry and naturally fall back to content / error.
//
// Logic:
//
//   const currentUA = $resource.user_agent;
//   const inRetry = currentUA && currentUA.length > 0;
//
//   const result = {
//       // Normal parse result (kept for old-version compat;
//       // new versions ignore this when retry fires)
//       content: parsed,
//       // or error: "..."
//   };
//
//   const wantRetry = /* your detection logic, e.g. anti-bot signature or user set in the URL hash*/;
//   if (wantRetry && !inRetry) {
//       result.retry = { user_agent: "AnyUserAgent/1.0" };
//   }
//
//   $done(result);


// ----------------------------------------------------------------
// Response headers and final URL (Quantumult X v1.10.0-build991)
//
// When the content was just downloaded over HTTP:
//
// $resource.headers contains the header fields of the response, the names in lower case.
// $resource.url contains the URL the content finally came from, after any redirect. It has no "#" part: the parameters are in $resource.link only.
//
// Both are missing for a resource read from a file, for older versions, and when a rewrite resource is parsed again at a save
// (see below), so read them with a check:
//
//   var headers = $resource.headers || {};
//   var userInfo = headers["subscription-userinfo"];
//
// The status is not given: a download that is not answered with 200 fails before the parser runs.


// ----------------------------------------------------------------
// Parameters of the resource itself in the parser's panel (Quantumult X v1.10.0-build991)
//
// The panel that edits the part of a resource's URL after "#" is drawn from three functions the parser puts on $parser:
// hashSchema(), hashToUI(hash) and uiToHash(values). The protocol is described in parser-helper-protocol.md.
//
// For a rewrite resource that is parsed with the resource parser, these three functions now read the resource as well:
// $resource.content is the text the resource was last downloaded as (an empty string when the app has none: the resource was
// never downloaded, has no resource parser, is not a rewrite resource, or the app is older). So a resource can declare
// parameters of its own and the panel can offer them. How a resource declares a parameter and how its value is put in is
// entirely the parser's business; the app knows neither. The example below is one way to do it.
//
// When the user saves, the app runs the parser once more on the same text with the new URL in $resource.link and takes the
// result at once, without a download. An error from the parser, or a line Quantumult X cannot take, refuses the save and
// is shown to the user.
//
// The three functions run on their own: nothing else of this file exists when they are called, so everything they need is
// inside them (they may call each other).
//
// The items are returned in groups. A group is shown as one block with its title above it, on the page of items to add
// and, from build 992 on, on the panel itself: this example puts what the resource declares into a group of its own
// ("Module"), apart from the parser's own parameters, and who made the resource into another ("About").
//
//
// What this example understands in a rewrite resource:
//
//   #!name=Example module
//   #!desc=Blocks two requests of example.com
//   #!author=Someone
//   #!arg switch Tracking = true
//   #!arg text Host = api.example.com
//   #!arg select Action = reject-200 | reject | reject-img
//   hostname = {{{Host}}}
//   ^https://{{{Host}}}/ad url {{{Action}}}
//   {{{Tracking}}}^https://{{{Host}}}/track url reject
//
// "#!arg <type> <name> = <default>" declares a parameter. A text takes what the user types, a select one of its options
// (the first is the default), and a switch puts nothing when it is on and "#" when it is off, which turns the line it
// stands in front of into a comment. "{{{name}}}" is where the value goes. The values are kept in the URL as
// "#arg.Tracking=false&arg.Host=cdn.example.com": the "arg." in front keeps them apart from parameters of the parser's own.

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


// ----------------------------------------------------------------
// The parse itself.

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
} else if (resourceType === "server") {
    var sampleA = "shadowsocks=ui-a.example.com:80, method=chacha20, password=pwd, obfs=http, obfs-host=bing.com, obfs-uri=/resource/file, fast-open=false, udp-relay=false, tag=Tag-A";
    var sampleB = "shadowsocks=ui-b.example.com:80, method=chacha20, password=pwd, obfs=http, obfs-host=bing.com, obfs-uri=/resource/file, fast-open=false, udp-relay=false, tag=Tag-B";
    var total = sampleA + "\n" + sampleB;
    $done({content : total});
} else {
    $done({content : $resource.content});
}
