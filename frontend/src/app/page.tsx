"use client";

import { useEffect, useMemo, useState } from "react";
import { useFhevm } from "@/fhevm/useFhevm";
import { ethers } from "ethers";
import { useFHEVoteApp } from "@/hooks/useFHEVoteApp";

// 使用与 zama_template 一致的地址映射（由 genabi 生成）
function getContractInfoByChainId(chainId: number | undefined): { address?: `0x${string}`; abi: any[] } {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const abiFile = require("@/abi/FHEVoteAppABI");
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const addrFile = require("@/abi/FHEVoteAppAddresses");
    const abi = (abiFile?.FHEVoteAppABI?.abi ?? []) as any[];
    if (!chainId) return { abi };
    const entry = addrFile?.FHEVoteAppAddresses?.[String(chainId)];
    const address = entry?.address as `0x${string}` | undefined;
    return { address, abi };
  } catch {
    return { abi: [] };
  }
}

export default function Page() {
  const [chainId, setChainId] = useState<number | undefined>(undefined);
  const [mounted, setMounted] = useState<boolean>(false);
  const [optionList, setOptionList] = useState<string[]>(["选项A", "选项B"]);
  const [title, setTitle] = useState<string>("示例投票");
  const [desc, setDesc] = useState<string>("这是一个加密投票示例");
  const [deadline, setDeadline] = useState<number>(Math.floor(Date.now() / 1000) + 3600);
  const [pollId, setPollId] = useState<string>("1");
  const [optionCount, setOptionCount] = useState<number>(3);
  const [voteIndex, setVoteIndex] = useState<number>(0);
  type PollRow = { id: number; title: string; description: string; options: string[]; deadline: number; creator: string; status: "进行中" | "已截止" };
  const [polls, setPolls] = useState<Array<PollRow>>([]);
  const [loadingPolls, setLoadingPolls] = useState<boolean>(false);
  const [selectedOptionByPoll, setSelectedOptionByPoll] = useState<Record<number, number | undefined>>({});
  const [resultsByPoll, setResultsByPoll] = useState<Record<number, bigint[]>>({});
  const [account, setAccount] = useState<string | undefined>(undefined);
  const [connecting, setConnecting] = useState<boolean>(false);

  const eip1193 = (globalThis as any).ethereum as ethers.Eip1193Provider | undefined;
  const { instance } = useFhevm({ provider: eip1193, enabled: true });

  useEffect(() => {
    (async () => {
      if (!eip1193) return;
      const hex = (await eip1193.request({ method: "eth_chainId" })) as string;
      setChainId(parseInt(hex, 16));
      try {
        const accs = (await eip1193.request({ method: "eth_accounts" })) as string[];
        setAccount(accs?.[0]);
      } catch {}
      if (typeof (eip1193 as any)?.on === "function") {
        (eip1193 as any).on("accountsChanged", (accs: string[]) => setAccount(accs?.[0]));
        (eip1193 as any).on("chainChanged", async () => {
          try {
            const chainHex = (await eip1193.request({ method: "eth_chainId" })) as string;
            setChainId(parseInt(chainHex, 16));
          } catch {}
        });
      }
    })();
  }, [eip1193]);

  const abi = useMemo(() => {
    const info = getContractInfoByChainId(chainId);
    return info.abi;
  }, [chainId]);

  useEffect(() => {
    setMounted(true);
  }, []);

  const { createPoll, vote, decryptResults, requestPublicResultsAccess, isBusy, message } = useFHEVoteApp({
    instance,
    provider: eip1193,
    contractAddress: getContractInfoByChainId(chainId).address,
    abi,
  });

  function pad2(n: number) { return String(n).padStart(2, "0"); }
  function toLocalDateTimeInputValue(seconds: number) {
    const d = new Date(seconds * 1000);
    const y = d.getFullYear();
    const m = pad2(d.getMonth() + 1);
    const day = pad2(d.getDate());
    const hh = pad2(d.getHours());
    const mm = pad2(d.getMinutes());
    const ss = pad2(d.getSeconds());
    return `${y}-${m}-${day}T${hh}:${mm}:${ss}`;
  }
  function parseLocalDateTimeInputValue(value: string) {
    // value format: YYYY-MM-DDTHH:mm[:ss]
    if (!value) return Math.floor(Date.now() / 1000);
    const [datePart, timePart = "00:00:00"] = value.split("T");
    const [yy, mo, dd] = datePart.split("-").map((s) => Number(s));
    const [hh, mi, ss = "0"] = timePart.split(":");
    const local = new Date(yy, mo - 1, dd, Number(hh), Number(mi), Number(ss));
    return Math.floor(local.getTime() / 1000);
  }
  function formatLocalDateTime(seconds: number) {
    return toLocalDateTimeInputValue(seconds).replace("T", " ");
  }
  function shorten(addr: string) { return addr.slice(0, 6) + "..." + addr.slice(-4); }
  const handleConnect = async () => {
    if (!eip1193) return;
    setConnecting(true);
    try {
      const accs = (await eip1193.request({ method: "eth_requestAccounts" })) as string[];
      setAccount(accs?.[0]);
      const hex = (await eip1193.request({ method: "eth_chainId" })) as string;
      setChainId(parseInt(hex, 16));
    } finally {
      setConnecting(false);
    }
  };

  const loadPolls = async () => {
    const info = getContractInfoByChainId(chainId);
    if (!info.address || !eip1193) return;
    try {
      setLoadingPolls(true);
      const rp = new ethers.BrowserProvider(eip1193);
      const c = new ethers.Contract(info.address, abi, rp);
      const total: bigint = await c.pollCount();
      const nowSec = Math.floor(Date.now() / 1000);
      const ids = Array.from({ length: Number(total) }, (_, i) => i + 1);
      const rows = await Promise.all(ids.map(async (id): Promise<PollRow | null> => {
        try {
          const r = await c.getPoll(id);
          const creator: string = r[0];
          const title: string = r[1];
          const description: string = r[2];
          const optionsArr: string[] = r[3];
          const deadlineBn: bigint = r[4];
          const deadlineNum = Number(deadlineBn);
          return {
            id,
            title,
            description,
            options: optionsArr,
            deadline: deadlineNum,
            creator,
            status: deadlineNum > nowSec ? ("进行中" as const) : ("已截止" as const),
          };
        } catch {
          return null;
        }
      }));
      const list: PollRow[] = rows.filter((x): x is NonNullable<typeof x> => !!x);
      list.sort((a, b) => b.id - a.id);
      setPolls(list);
    } finally {
      setLoadingPolls(false);
    }
  };

  useEffect(() => {
    loadPolls();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chainId, eip1193]);

  const handleCreate = async () => {
    await createPoll(title, desc, optionList.map((s) => s.trim()).filter(Boolean), deadline);
    await loadPolls();
  };

  const handleAddOption = () => {
    setOptionList((prev) => (prev.length >= 16 ? prev : [...prev, ""]));
  };

  const handleChangeOption = (index: number, value: string) => {
    setOptionList((prev) => prev.map((v, i) => (i === index ? value : v)));
  };

  const handleSelectOption = (pollIdNum: number, idx: number) => {
    setSelectedOptionByPoll((prev) => ({ ...prev, [pollIdNum]: idx }));
  };

  const handleSubmitVote = async (pollIdNum: number, optionCountNum: number) => {
    const idx = selectedOptionByPoll[pollIdNum];
    if (idx === undefined) return;
    await vote(BigInt(pollIdNum), idx, optionCountNum);
  };

  const handleGrantDecrypt = async (pollIdNum: number) => {
    await requestPublicResultsAccess(BigInt(pollIdNum));
  };

  const handleDecrypt = async (pollIdNum: number, optionCountNum: number) => {
    try {
      const res = await decryptResults(BigInt(pollIdNum), optionCountNum);
      setResultsByPoll((prev) => ({ ...prev, [pollIdNum]: res }));
    } catch (e: any) {
      const msg = (e?.message || e?.toString?.() || "").toLowerCase();
      const unauthorized = msg.includes("not authorized") || msg.includes("is not authorized to user decrypt handle");
      if (!unauthorized) throw e;
      await handleGrantDecrypt(pollIdNum);
      const res2 = await decryptResults(BigInt(pollIdNum), optionCountNum);
      setResultsByPoll((prev) => ({ ...prev, [pollIdNum]: res2 }));
    }
  };

  const containerStyle = { maxWidth: 1040, margin: "24px auto", padding: 16 } as const;
  const gridStyle = { display: "grid", gap: 16 } as const;
  const cardStyle = { background: "#fff", borderRadius: 12, border: "1px solid #e5e7eb", boxShadow: "0 1px 2px rgba(0,0,0,0.04)", padding: 16 } as const;
  const btn = { padding: "8px 14px", borderRadius: 8, border: "1px solid #2563eb", background: "#2563eb", color: "#fff", cursor: "pointer" } as const;
  const btnGhost = { padding: "8px 14px", borderRadius: 8, border: "1px solid #d1d5db", background: "#fff", color: "#111827", cursor: "pointer" } as const;
  const input = { padding: "8px 10px", borderRadius: 8, border: "1px solid #d1d5db", width: "100%" } as const;
  const label = { display: "grid", gap: 6 } as const;
  const row = { display: "grid", gap: 12, gridTemplateColumns: "1fr 1fr" } as const;
  const header = { display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 } as const;
  const badge = (variant: "ok" | "warn") => ({ display: "inline-block", padding: "2px 8px", borderRadius: 9999, fontSize: 12, color: variant === "ok" ? "#065f46" : "#92400e", background: variant === "ok" ? "#d1fae5" : "#fef3c7", border: `1px solid ${variant === "ok" ? "#10b981" : "#f59e0b"}` }) as const;

  return (
    <div style={containerStyle}>
      <div style={{ ...header, marginBottom: 20 }}>
        <h1 style={{ margin: 0 }}>FHEVM 加密投票</h1>
        <div style={{ display: "flex", alignItems: "center", gap: 12, color: "#6b7280" }}>
          <span>
            链: <span suppressHydrationWarning>{chainId ?? "-"}</span> · 合约: {getContractInfoByChainId(chainId).address ?? "未配置"}
          </span>
          <span>·</span>
          {!mounted ? (
            <span suppressHydrationWarning>钱包: -</span>
          ) : eip1193 ? (
            account ? (
              <span>钱包: {shorten(account)}</span>
            ) : (
              <button
                style={{ padding: "6px 10px", borderRadius: 8, border: "1px solid #2563eb", background: "#2563eb", color: "#fff", cursor: "pointer" }}
                onClick={handleConnect}
                disabled={connecting}
              >{connecting ? "连接中..." : "连接钱包"}</button>
            )
          ) : (
            <span>未检测到钱包</span>
          )}
        </div>
      </div>

      {message && (
        <div style={{ marginBottom: 12, padding: "8px 12px", borderRadius: 8, border: "1px solid #d1d5db", background: "#f9fafb", color: "#374151" }}>{message}</div>
      )}

      <div style={gridStyle}>
        <section style={cardStyle}>
          <div style={header}>
            <h2 style={{ margin: 0 }}>创建投票</h2>
          </div>
          <div style={{ ...gridStyle, gap: 12 }}>
            <label style={label}>标题<input style={input} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
            <label style={label}>描述<input style={input} value={desc} onChange={(e) => setDesc(e.target.value)} /></label>
            <div style={{ display: "grid", gap: 8 }}>
              <div style={{ fontWeight: 600 }}>选项</div>
              <div style={{ display: "grid", gap: 6 }}>
                {optionList.map((opt, i) => (
                  <div key={i} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ width: 24, color: "#6b7280", textAlign: "right" }}>{i + 1}.</span>
                    <input style={input} value={opt} onChange={(e) => handleChangeOption(i, e.target.value)} />
                  </div>
                ))}
              </div>
              <div>
                <button style={btnGhost} onClick={handleAddOption} disabled={optionList.length >= 16}>添加选项</button>
              </div>
            </div>
            <div style={row}>
              <label style={label}>截止时间<input style={input} type="datetime-local" step={1} value={toLocalDateTimeInputValue(deadline)} onChange={(e) => setDeadline(parseLocalDateTimeInputValue(e.target.value))} /></label>
              <div style={{ display: "flex", alignItems: "end" }}>
                <button
                  style={btn}
                  disabled={
                    isBusy ||
                    !instance ||
                    !getContractInfoByChainId(chainId).address ||
                    optionList.map((s) => s.trim()).filter(Boolean).length < 2
                  }
                  onClick={handleCreate}
                >创建</button>
              </div>
            </div>
          </div>
        </section>

        {/* 投票提交已整合到下面“全部投票”每个卡片中 */}

        <section style={cardStyle}>
          <div style={header}>
            <h2 style={{ margin: 0 }}>全部投票</h2>
            <div style={{ display: "flex", gap: 8 }}>
              <button style={btnGhost} onClick={loadPolls} disabled={loadingPolls}>{loadingPolls ? "刷新中..." : "刷新"}</button>
            </div>
          </div>
          {!mounted ? (
            <div style={{ color: "#6b7280" }}>加载中...</div>
          ) : (
            <>
              {(!getContractInfoByChainId(chainId).address || !eip1193) && (
                <div style={{ color: "#6b7280" }}>无法读取：缺少合约地址或钱包提供者</div>
              )}
              {polls.length === 0 && (getContractInfoByChainId(chainId).address && eip1193) && (
                <div style={{ color: "#6b7280" }}>{loadingPolls ? "加载中..." : "暂无投票"}</div>
              )}
            </>
          )}
          <div style={{ display: "grid", gap: 12 }}>
            {polls.map((p) => {
              const selectedIdx = selectedOptionByPoll[p.id];
              const canVote = p.status === "进行中" && !!instance && !!getContractInfoByChainId(chainId).address && !isBusy;
              const canDecrypt = p.status === "已截止" && !!instance && !!getContractInfoByChainId(chainId).address && !isBusy;
              const res = resultsByPoll[p.id];
              return (
                <div key={p.id} style={{ ...cardStyle, border: "1px dashed #e5e7eb" }}>
                  <div style={{ ...header, marginBottom: 8 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <strong>#{p.id}</strong>
                      <span style={badge(p.status === "进行中" ? "ok" : "warn")}>{p.status}</span>
                    </div>
                    <div style={{ color: "#6b7280", fontSize: 12 }}>截止: {formatLocalDateTime(p.deadline)}</div>
                  </div>
                  <div style={{ ...gridStyle, gap: 8 }}>
                    <div><strong>标题</strong>：{p.title}</div>
                    <div><strong>描述</strong>：{p.description}</div>
                    <div><strong>创建者</strong>：{p.creator}</div>
                    <div style={{ display: "grid", gap: 8 }}>
                      <div style={{ fontWeight: 600 }}>选项</div>
                      <div style={{ display: "grid", gap: 6 }}>
                        {p.options.map((opt, i) => (
                          <label key={i} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <input
                              type="radio"
                              name={`poll-${p.id}`}
                              checked={selectedIdx === i}
                              onChange={() => handleSelectOption(p.id, i)}
                              disabled={!canVote}
                            />
                            <span>{opt}</span>
                          </label>
                        ))}
                      </div>
                      <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                        <button
                          style={btn}
                          disabled={!canVote || selectedIdx === undefined}
                          onClick={() => handleSubmitVote(p.id, p.options.length)}
                        >提交投票</button>
                        <button
                          style={btnGhost}
                          disabled={!canDecrypt}
                          onClick={() => handleGrantDecrypt(p.id)}
                        >申请结果解密授权</button>
                        <button
                          style={btnGhost}
                          disabled={!canDecrypt}
                          onClick={() => handleDecrypt(p.id, p.options.length)}
                        >查看结果</button>
                      </div>
                      {Array.isArray(res) && res.length === p.options.length && (
                        <div style={{ marginTop: 8, color: "#111827" }}>
                          <div style={{ fontWeight: 600 }}>解密结果</div>
                          <ul style={{ margin: 0, paddingLeft: 18 }}>
                            {res.map((v, i) => (
                              <li key={i}>{p.options[i]}：{String(v)}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

      </div>
    </div>
  );
}


