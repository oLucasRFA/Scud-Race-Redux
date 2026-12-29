# Optional private TURN for Redux

Direct WebRTC works without installing this server. For networks that cannot connect directly, use a Linux host with a public IPv4 address, coturn and Node.js. No domain is required. This example uses TURN over UDP and TCP, without TURN TLS. WebRTC encrypts the game data. Networks blocking both transports on port 3478 may still fail.

From this directory on a fresh Debian server, as root, create a private configuration once. Keep the resulting file outside Git. Set the public address assigned to the interface. Behind static NAT also configure coturn external-ip and forward the same ports.

~~~sh
apt install coturn nodejs openssl
umask 077
install -o root -g turnserver -m 640 turnserver.conf /etc/turnserver.conf
printf 'static-auth-secret=%s\n' "$(openssl rand -hex 32)" >> /etc/turnserver.conf
systemctl enable coturn
systemctl restart coturn
systemctl status coturn
node issue.cjs /etc/turnserver.conf
~~~

Allow inbound TCP and UDP 3478 and UDP 49160–49259. Restrict relay egress to public destinations at the firewall, including blocking cloud metadata and administrative networks. Monitor traffic and service logs. Issue a different four-hour login for each player. Send it privately, never the server secret. Reissue before long sessions. Rotate the secret and restart to revoke issued credentials.

In Online choose Relay before hosting or joining. Enter the IPv4 address or hostname, temporary username and password. Share only the five-character room code. Check the lobby for the selected route. Test from two networks and verify a relayed candidate pair before treating the deployment as operational.
