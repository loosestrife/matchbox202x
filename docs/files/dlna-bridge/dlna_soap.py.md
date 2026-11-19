# dlna-bridge/dlna_soap.py

## Purpose
UPnP/SOAP plumbing for the DLNA bridge: device-description XML fetching, `ConnectionManager.GetProtocolInfo` queries, DIDL-Lite metadata generation, and AVTransport playback SOAP calls.

## Role in the architecture
The protocol-level client that turns a discovered renderer LOCATION into a usable `DLNADevice` (description + Sink capabilities) and that actually tells the renderer to play a URL. Called from `DLNAMediaManager.fetch_device_info` and `play_media`; it has no direct XINTENT involvement.

## Key exports / API
- `query_get_protocol_info_soap(connection_manager_url, dev=None) -> (supported_mimes: set, accept_val: str)`
- `fetch_and_parse_device_description(location, protocol_info_fetcher) -> DLNADevice | None`
- `build_didl_lite_metadata(name, clean_mime, media_url, is_live_stream=False) -> str`
- `execute_soap_playback(dev, media_url, didl_xml)`
- Internal: `_extract_sink_mimes`, `_find_xml_text`, `_populate_device_services`, `_post_soap_action`
- Constants: `DEFAULT_MIMES`, `DEFAULT_ACCEPT`, `UPNP_CLASS_PREFIXES` (audio→musicItem, image→photo)

## Dependencies
- Imports: stdlib (`html`, `logging`, `urllib.error`, `urllib.parse`, `urllib.request`, `uuid`, `xml.etree.ElementTree`, `typing`); `dlna_probe` (`DLNADevice`, `apply_device_quirks`, `build_accept_header_from_sink`).
- Used by: `dlna_media_manager.py` (all four public functions). Nothing else.

## Notes
- SOAP actions issued: `urn:schemas-upnp-org:service:ConnectionManager:1#GetProtocolInfo`, `AVTransport:1#SetAVTransportURI`, `AVTransport:1#Play` (InstanceID 0, Speed 1).
- `fetch_and_parse_device_description` rejects devices whose `deviceType` doesn't contain `MediaRenderer` or that lack an AVTransport control URL; the UDN falls back to a random uuid.
- `build_didl_lite_metadata` HTML-escapes the whole DIDL string (title/URL are escaped first, then the entire string again) — the double escaping is intentional because the DIDL is embedded inside a SOAP envelope.
- Live streams are flagged in `protocolInfo` with `DLNA.ORG_OP=00;DLNA.ORG_CI=1`; seekable media with `OP=01;CI=0`.
- Timeouts: 3s for description and GetProtocolInfo fetches, 5s per playback SOAP POST; failures log the full response headers/body.
