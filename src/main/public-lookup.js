const dns = require('node:dns');

function isPublic(address, ipaddr = require('ipaddr.js')) {
  const ip = ipaddr.parse(address);
  return ip.range() === 'unicast' && (ip.kind() === 'ipv4' || ip.match(ipaddr.parse('2000::'), 3));
}

// Supply checked addresses directly to the TLS socket. A second DNS lookup
// between validation and connection could resolve to a different address.
function lookup(hostname, options, done, ipaddr) {
  dns.lookup(hostname, { all: true, family: options.family || 0 }, (err, list) => {
    if (err || !list.length || list.some(({ address }) => !isPublic(address, ipaddr)))
      return done(new Error('invalid_address'));
    if (options.all) return done(null, list);
    done(null, list[0].address, list[0].family);
  });
}

module.exports = { isPublic, lookup };
