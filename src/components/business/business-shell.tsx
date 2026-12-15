import Link from "next/link";
import { ArrowLeft, ArrowLeftRight, ChevronDown, ChevronRight, CreditCard, House, Monitor, QrCode, Settings2, Store, Utensils, Wallet } from "lucide-react";
import { MerchantMark } from "@/components/design-system/merchant-media";
import type { businessAccess } from "@/features/venues/services/business";
import s from "./business.module.css";

type Access = Awaited<ReturnType<typeof businessAccess>>;
export type Business = Extract<Access, {state: "ready"}>;

const issues = {
  error: ["No se pudo comprobar el acceso", "Reintenta la consulta antes de cambiar de cuenta."],
  access: ["Comprueba tu sesión", "Accede con la cuenta vinculada a tu comercio."],
  denied: ["Permisos insuficientes", "Necesitas acceso como propietario o gestor de este comercio."],
  empty: ["Aún no tienes comercios", "Solicita que vinculemos tu cuenta con el negocio."],
};

export function AccessState({ access }: { access: Exclude<Access,Business> }) {
  const state = access.state;
  return <main className={s.shell}><div className={s.narrow}>
    <Link className={s.back} href="/cuenta"><ArrowLeft size={17}/> Mi cuenta</Link>
    {access.state === "choose" ? <>
      <h1>Elige tu comercio</h1>
      {access.allowed.map(v => <Link className={s.choice} key={v.id} href={businessHref(v.id)}>
        <MerchantMark name={v.name}/><span><strong>{v.name}</strong><small>{v.membershipRole === "owner" ? "Propietario" : "Gestor"}</small></span><ChevronRight/>
      </Link>)}
    </> : <>
      <h1>{issues[access.state][0]}</h1><p role="status">{issues[access.state][1]}</p>
      <Link className={s.primary} href={state === "access" ? "/acceder" : state === "empty" ? "/unete#solicitud" : state === "error" ? "/panel-comercio" : "/cuenta"}>
        {state === "access" ? "Iniciar sesión" : state === "empty" ? "Solicitar acceso" : state === "error" ? "Reintentar" : "Comprobar cuenta"}
      </Link>
    </>}
  </div></main>;
}

export function businessHref(id: string, view: Section = "inicio") {
  const local = encodeURIComponent(id);
  if (view === "card" || view === "screen" || view === "wallet") {
    return `/panel-comercio/${local}/${view === "wallet" ? "card/wallet" : view}`;
  }
  return `/panel-comercio?local=${local}${view === "inicio" ? "" : "&vista=" + view}`;
}

export function BusinessBar({ access, home=false }: { access: Business; home?: boolean }) {
  return <header className={s.bar}>
    <Link href={home ? "/cuenta" : businessHref(access.venue.id)} className={s.back}>
      <ArrowLeft size={17} />{home ? "Mi cuenta" : access.venue.name}
    </Link>
    {access.multiple && <Link className={s.change} href="/panel-comercio"><ArrowLeftRight size={16}/> Cambiar<span className="sr-only"> de comercio</span></Link>}
  </header>;
}

const sections = [
  ["inicio", "Inicio", House], ["negocio", "Mi establecimiento", Store], ["productos", "Mi carta", Utensils],
  ["card", "Pickya Card", CreditCard], ["screen", "Pickya Screen", Monitor], ["wallet", "Pickya Wallet", Wallet],
  ["link", "Pickya QR", QrCode], ["configuracion", "Configuración", Settings2],
] as const;
export type Section = typeof sections[number][0];

export function BusinessNav({ access, current }: { access: Business; current: Section }) {
  const product = current === "card" || current === "screen" || current === "wallet";
  const links = <nav className={s.nav} aria-label="Gestión del establecimiento">
    {sections.map(([key, label, Icon]) => <Link key={key} aria-current={current === key ? "page" : undefined}
      href={businessHref(access.venue.id, key)}>
      <Icon aria-hidden="true" size={19}/><span>{label}</span>
    </Link>)}
  </nav>;
  const label = sections.find(([key]) => key === current)?.[1];
  return <div className={product ? s.productNav : s.navArea}>
    <details className={s.mobileNav} key={current}>
      <summary><span>Secciones <strong>{label}</strong></span><ChevronDown size={18} aria-hidden="true"/></summary>
      {links}
    </details>
    <div className={s.desktopNav}>{links}</div>
  </div>;
}
