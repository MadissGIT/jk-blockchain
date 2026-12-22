"use client";
import { useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Check,
  CircleCheck,
  CircleX,
  Copy,
  Database,
  History,
  LogOut,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
  Vote,
  Wallet,
  LoaderCircle,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import {
  useAccount,
  useConnect,
  useDisconnect,
  usePublicClient,
  useSwitchChain,
  useWriteContract,
} from "wagmi";
import { isAddressEqual, parseEventLogs, type Address, type Hash, type TransactionReceipt } from "viem";
import { useScaffoldReadContract, useDeployedContractInfo } from "~~/hooks/scaffold-eth";
import scaffoldConfig from "~~/scaffold.config";
import deployments from "~~/contracts/deployedContracts";

const [chain] = scaffoldConfig.targetNetworks;
const poll = deployments[chain.id].Voting;
const { address, abi } = poll;
const short = (s: string) => s.slice(0, 6) + "…" + s.slice(-4);
const time = new Intl.DateTimeFormat("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const common = { retry: false, refetchInterval: scaffoldConfig.pollingInterval } as const;

function CopyValue({ value, label }: { value: string; label: string }) {
  const [message, set] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      set("Скопировано");
    } catch {
      window.prompt("Скопируйте значение", value);
    }
    setTimeout(() => set(""), 1600);
  }
  return (
    <button type="button" className="copy" aria-label={"Скопировать " + label} title={value} onClick={copy}>
      {message || short(value)} <Copy size={14} />
    </button>
  );
}

function Summary({ yes, no, results }: { yes: bigint; no: bigint; results: boolean }) {
  const total = yes + no;
  const percent = total ? Number((yes * 1000n + total / 2n) / total) / 10 : 0;
  const format = (x: number) => x.toLocaleString("ru-RU", { maximumFractionDigits: 1 }) + "%";
  return (
    <section className="panel summary">
      <h2>Итоги голосования</h2>
      <div className="stats">
        <div
          className="ring"
          style={{
            background: total ? "conic-gradient(var(--mint) " + percent + "%, var(--peach) 0)" : "#42615b",
          }}
        >
          <div>
            <b>{String(total)}</b>
            <small>Всего голосов</small>
          </div>
        </div>
        <div className="legend">
          <div>
            <i />
            За <strong>{String(yes)}</strong>
            <span>{format(percent)}</span>
          </div>
          <div>
            <i />
            Против <strong>{String(no)}</strong>
            <span>{format(total ? 100 - percent : 0)}</span>
          </div>
        </div>
      </div>
      <p className={total ? "verdict" : undefined}>
        {!total ? "Голосов пока нет" : yes === no ? "Ничья" : yes > no ? "Победает «За»" : "Победает «Против»"}
      </p>
      <Link href={results ? "/" : "/results"}>
        {results ? "К голосованию" : "История голосов"} <ArrowUpRight size={19} />
      </Link>
    </section>
  );
}

const blockTimes = new Map<bigint, number>();

function Journal({ account }: { account?: Address }) {
  const client = usePublicClient({ chainId: chain.id });
  const [mine, filter] = useState(false);
  const own = Boolean(account && mine);
  const logs = useQuery({
    queryKey: ["VoteCast", address, own ? account : null],
    queryFn: async () => {
      const events = await client!.getContractEvents({
        address,
        abi,
        eventName: "VoteCast",
        fromBlock: BigInt(poll.deployedOnBlock),
        toBlock: "latest",
        strict: true,
        args: own ? { voter: account } : undefined,
      });
      events.reverse();
      const numbers = [...new Set(events.map((log) => log.blockNumber))].filter((n) => !blockTimes.has(n));
      (await Promise.all(numbers.map((blockNumber) => client!.getBlock({ blockNumber })))).forEach((b) =>
        blockTimes.set(b.number, Number(b.timestamp) * 1000),
      );
      return events.map((log) => ({ ...log, time: time.format(blockTimes.get(log.blockNumber)!) }));
    },
    enabled: !!client,
    ...common,
  });
  return (
    <section className="panel journal">
      <div className="row">
        <h2>
          <History size={22} /> История голосов
        </h2>
        {account && (
          <label>
            <input type="checkbox" checked={mine} onChange={(e) => filter(e.target.checked)} /> Мой голос
          </label>
        )}
      </div>
      {logs.isError ? (
        <p role="alert">Не удалось загрузить события. Проверьте соединение с Hardhat.</p>
      ) : !logs.data ? (
        <p>Читаем события…</p>
      ) : !logs.data.length ? (
        <p>{own ? "Этот адрес ещё не голосовал." : "Голосов пока нет."}</p>
      ) : (
        <div className="tableWrap">
          <table>
            <thead>
              <tr>
                <th>№</th>
                <th>Адрес</th>
                <th>Ответ</th>
                <th>Блок</th>
                <th>Время</th>
                <th>Транзакция</th>
              </tr>
            </thead>
            <tbody>
              {logs.data.map((log) => (
                <tr key={log.transactionHash + log.logIndex}>
                  <td>{String(log.args.number)}</td>
                  <td>
                    <CopyValue value={log.args.voter} label="адрес" />
                  </td>
                  <td>
                    <span className={log.args.support ? "tag" : "tag against"}>
                      {log.args.support ? "За" : "Против"}
                    </span>
                  </td>
                  <td>#{String(log.blockNumber)}</td>
                  <td>{log.time}</td>
                  <td>
                    <CopyValue value={log.transactionHash} label="хеш" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

type BallotProps = {
  account?: Address;
  correct: boolean;
  connect: () => void;
  busy: boolean;
  refresh: () => void;
};
function Ballot({ account, correct, connect, busy, refresh }: BallotProps) {
  const [support, select] = useState<boolean>();
  const [status, setStatus] = useState<"idle" | "sign" | "pending" | "checking" | "ok" | "failed" | "unknown">("idle");
  const [error, setError] = useState("");
  const [hash, setHash] = useState<Hash>();
  const client = usePublicClient({ chainId: chain.id });
  const { writeContractAsync } = useWriteContract();
  const choice = useScaffoldReadContract({
    contractName: "Voting",
    functionName: "choiceOf",
    args: [account ?? "0x0000000000000000000000000000000000000000"],
    query: { ...common, enabled: !!account },
  });
  const waiting = status === "sign" || status === "pending" || status === "checking";
  const awaitingConfirmation = waiting || status === "unknown";
  const voted = status === "ok" || (!awaitingConfirmation && !!choice.data);
  const locked = awaitingConfirmation || voted;
  async function send() {
    if (!account || !correct) return connect();
    if (support === undefined || locked || !client || choice.data !== 0) return;
    setStatus("sign");
    setHash(undefined);
    setError("");
    let sent: Hash | undefined;
    try {
      sent = await writeContractAsync({
        address,
        abi,
        functionName: "vote",
        args: [support],
        chainId: chain.id,
        account,
      });
      setHash(sent);
      setStatus("pending");
      settle(await client.waitForTransactionReceipt({ hash: sent, timeout: 60000 }), account, support);
    } catch (e) {
      const reason = String(e);
      if (sent) {
        setStatus("unknown");
        setError("Нет подтверждения. Проверьте историю по хешу транзакции.");
      } else {
        setStatus("failed");
        setError(
          /reject|denied|4001/i.test(reason)
            ? "Подписание отменено. Голос не отправлен."
            : /Already voted/i.test(reason)
              ? "Этот адрес уже голосовал."
              : /insufficient funds/i.test(reason)
                ? "Недостаточно тестовых ETH для комиссии."
                : "Не удалось отправить голос. Проверьте кошелёк и сеть Hardhat.",
        );
      }
    } finally {
      void choice.refetch();
      refresh();
    }
  }
  function settle(receipt: TransactionReceipt, voter: Address, voteSupport: boolean) {
    setHash(receipt.transactionHash);
    const votes = parseEventLogs({
      abi,
      eventName: "VoteCast",
      strict: true,
      logs: receipt.logs.filter((log) => isAddressEqual(log.address, address)),
    });
    const voteConfirmed = votes.some(
      ({ args }) => isAddressEqual(args.voter, voter) && args.support === voteSupport,
    );
    if (receipt.status !== "success" || !voteConfirmed) {
      setError("Сеть не подтвердила голос. Проверьте историю.");
      setStatus("failed");
    } else setStatus("ok");
  }
  async function check() {
    if (!client || !hash || !account || support === undefined || waiting) return;
    setStatus("checking");
    setError("");
    try {
      settle(await client.getTransactionReceipt({ hash }), account, support);
    } catch {
      setStatus("unknown");
      setError("Транзакция ещё не включена в блок. Повторите проверку через минуту.");
    } finally {
      void choice.refetch();
      refresh();
    }
  }
  const picked = choice.data ? choice.data === 1 : support;
  const text = !account
    ? "Подключить MetaMask"
    : !correct
      ? "Перейти в Hardhat"
      : status === "sign"
        ? "Подтвердите в кошельке"
        : status === "pending"
          ? "Ждём подтверждения сети"
          : status === "checking"
            ? "Проверяем транзакцию"
            : "Отправить голос";
  return (
    <section className="panel ballot">
      <h2>{voted ? "Ваш голос" : "Выберите ответ"}</h2>
      <div className="options">
        {[true, false].map((flag) => {
          const Icon = flag ? ThumbsUp : ThumbsDown;
          return (
            <button
              key={String(flag)}
              aria-pressed={picked === flag}
              disabled={locked || !account}
              onClick={() => {
                select(flag);
                setError("");
              }}
              className={flag ? "yes" : "no"}
            >
              <Icon size={23} />
              {flag ? "За" : "Против"}
              <span>{picked === flag && <Check size={14} />}</span>
            </button>
          );
        })}
      </div>
      <div aria-live="polite">
        {voted ? (
          <div className="success">
            <CircleCheck size={21} />
            {status === "ok" ? "Голос учтён" : "Вы уже проголосовали"}
            {hash && <CopyValue value={hash} label="хеш" />}
          </div>
        ) : (
          <button
            className="primary"
            onClick={send}
            disabled={
              busy ||
              locked ||
              Boolean(account && correct && (support === undefined || choice.data !== 0 || choice.isError))
            }
          >
            {waiting || busy ? <LoaderCircle className="spin" /> : account ? <Vote /> : <Wallet />}
            {text}
          </button>
        )}
        {error && !voted && (
          <p className="warning" role="alert">
            {error} {hash && <CopyValue value={hash} label="хеш" />}
            {status === "unknown" && (
              <button type="button" onClick={check}>
                Проверить статус
              </button>
            )}
          </p>
        )}
        {choice.isError && !voted && <p role="alert">Не удалось проверить адрес. Повторяем запрос…</p>}
      </div>
      <small>
        <ShieldCheck size={17} />
        {voted ? "Повторный голос с этого адреса запрещён." : "Адрес и ответ видны в истории голосов."}
      </small>
    </section>
  );
}

export default function Poll({ results = false }: { results?: boolean }) {
  const { address: account, chainId } = useAccount();
  const { connectAsync, connectors, isPending } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChainAsync, isPending: switching } = useSwitchChain();
  const [notice, setNotice] = useState("");
  const tally = useScaffoldReadContract({ contractName: "Voting", functionName: "results", query: common });
  const contract = useDeployedContractInfo({ contractName: "Voting" });
  const unavailable = tally.isError || (!contract.isLoading && !contract.data);
  const ready = tally.data && !unavailable;
  async function connect() {
    setNotice("");
    try {
      if (account) {
        await switchChainAsync({ chainId: chain.id });
        return;
      }
      const connector = connectors.find((c) => c.id === "io.metamask") ?? connectors[0];
      if (!connector || !(await connector.getProvider())) {
        setNotice("MetaMask не найден. Установите расширение и обновите страницу.");
        return;
      }
      await connectAsync({ connector });
    } catch (e) {
      setNotice(
        /reject|denied|4001/i.test(String(e))
          ? "Запрос отменён в кошельке."
          : "Не удалось подключиться. Проверьте MetaMask и локальную сеть Hardhat.",
      );
    }
  }
  return (
    <>
      <header>
        <div className="wrap">
          <Link href="/" className="brand">
            <Vote size={33} strokeWidth={2.4} />
            Кворум
          </Link>
          <nav>
            <Link aria-current={!results ? "page" : undefined} href="/">
              Голосование
            </Link>
            <Link aria-current={results ? "page" : undefined} href="/results">
              Результаты
            </Link>
          </nav>
          {account ? (
            <div className="wallet">
              <Wallet size={18} />
              {short(account)}
              <button
                aria-label="Отключить кошелёк"
                title="Отключить кошелёк"
                onClick={() => {
                  disconnect();
                  setNotice("");
                }}
              >
                <LogOut size={16} />
              </button>
            </div>
          ) : (
            <button className="wallet" onClick={connect} disabled={isPending}>
              <Wallet size={18} />
              Подключить<span> кошелёк</span>
            </button>
          )}
        </div>
      </header>
      <main className="wrap">
        {notice && (
          <div role="alert" className="warning">
            <CircleX size={19} />
            {notice}
          </div>
        )}
        {account && chainId !== chain.id && (
          <div className="warning">
            Для голосования выберите Hardhat (31337). <button onClick={connect}>Сменить сеть</button>
          </div>
        )}
        <div className="intro">
          <div>
            <div className="kicker">
              <i />
              {results ? "Результаты опроса" : "Открытое голосование"}
            </div>
            <h1>{unavailable ? "Нет связи с контрактом" : tally.data?.[0] ?? "Загружаем опрос…"}</h1>
            <p>
              {results
                ? "История формируется из событий контракта Voting."
                : "Один адрес — один голос. Изменить ответ нельзя."}
            </p>
          </div>
          <img src="/ballot.svg" width="270" height="185" alt="" />
        </div>
        {ready && tally.data ? (
          <div className={"grid" + (results ? " results" : "")}>
            {results ? (
              <Journal account={account} />
            ) : (
              <Ballot
                key={account ?? "off"}
                account={account}
                correct={chainId === chain.id}
                connect={connect}
                busy={isPending || switching}
                refresh={() => void tally.refetch()}
              />
            )}
            <Summary yes={tally.data[1]} no={tally.data[2]} results={results} />
          </div>
        ) : (
          <section className="panel offline">
            {unavailable
              ? "Запустите локальный узел командой npm run chain и разверните контракт через npm run deploy. Приложение повторит запрос автоматически."
              : "Подключаемся к Hardhat…"}
          </section>
        )}
        <footer>
          <span>
            <Database size={16} /> Hardhat · 31337
          </span>
          <span>
            Контракт <CopyValue value={address} label="адрес контракта" />
          </span>
        </footer>
      </main>
    </>
  );
}
