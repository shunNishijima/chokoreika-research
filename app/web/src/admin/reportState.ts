import { useEffect, useState } from "react";

// Keep the original key for the all-SC report so existing comments remain available.
export function commentKey(host: string) {
  return host ? `choko-report-comment:sc:${encodeURIComponent(host)}` : "choko-report-comment";
}

export function useSelectedHost(hosts: string[] | undefined, hostsReady: boolean) {
  const [selectedHost, setHost] = useState("");
  const host = hostsReady && hosts && selectedHost && !hosts.includes(selectedHost) ? "" : selectedHost;
  useEffect(() => { if (host !== selectedHost) setHost(host); }, [host, selectedHost]);
  return { host, setHost };
}

export function useReportState(hosts: string[] | undefined, hostsReady: boolean) {
  const { host, setHost } = useSelectedHost(hosts, hostsReady);
  const [comments, setComments] = useState<Record<string, string>>({});
  const key = commentKey(host);
  const comment = Object.prototype.hasOwnProperty.call(comments, key) ? comments[key] : (() => {
    try { return localStorage.getItem(key) ?? ""; } catch { return ""; }
  })();
  const setComment = (value: string) => {
    setComments((current) => ({ ...current, [key]: value }));
    try { localStorage.setItem(key, value); } catch { /* The comment stays available until the page is closed. */ }
  };
  return { host, setHost, comment, setComment };
}
