import { describe, expect, it } from "vitest";
import { selectBusiness, favoriteOrder, qrDestination } from "@/features/venues/commercial";
import { publicLabel } from "@/features/pricing/public-label";
import type { OwnedVenue } from "@/features/auth/types";

const a: OwnedVenue = { name:"A", id:"a", slug:"a", membershipRole:"owner" };
const b: OwnedVenue = { name:"B", id:"b", slug:"b", membershipRole:"manager" };
const editor: OwnedVenue = { ...a, membershipRole:"editor" };

describe("Comercio seleccionado", () => {
  it("omite la elección si hay un solo comercio gestionable", () => {
    expect(selectBusiness([editor,b])).toMatchObject({state:"ready", venue:b, multiple:false});
    expect(selectBusiness([a,b]).state).toBe("choose");
    expect(selectBusiness([a,b],"b")).toMatchObject({state:"ready", venue:b, multiple:true});
  });
  it("no abre otro comercio tras una baja", () => {
    expect(selectBusiness([a],"b").state).toBe("denied");
    expect(selectBusiness([editor]).state).toBe("denied");
    expect(selectBusiness([]).state).toBe("empty");
  });
  it("construye únicamente el destino público", () => {
    expect(qrDestination("https://example.test/otra?x=1","bar 1")).toBe("https://example.test/q/bar%201");
    for (const slug of ["","..","/manage/demo","bar#x","?next=x"]) expect(qrDestination("https://example.test",slug)).toBeNull();
  });
  it("respeta la prioridad de los favoritos", () => {
    expect([favoriteOrder(true,true,true),favoriteOrder(false,true,true),favoriteOrder(false,false,true),favoriteOrder(false,false,false)]).toEqual([0,1,2,3]);
  });
  it("no filtra importes cuando no corresponde mostrarlos", () => {
    const item = { price_amount:1450, currency:"EUR", price_display_mode:"fixed", price_display_text:null } as const;
    expect(publicLabel(item,false)).toBeNull();
    expect(publicLabel({...item,price_display_mode:"hidden"},true)).toBeNull();
    expect(publicLabel({...item,price_display_mode:"variable"},true)).toBeNull();
    expect(publicLabel(item,true)).toContain("14");
  });
});
