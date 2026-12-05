import { ContentPackService } from "./content-pack.service";

// 诊断报告 P1-15d：客户端不传 personaId 时，本租户自己的人设也要生效。
describe("ContentPackService default persona (allrec Q26)", () => {
  const ai = {
    generateText: jest.fn().mockResolvedValue({
      text: '{"titles":["a"],"body":"b","hashtags":[]}',
      tokens: { prompt: 1, completion: 1 },
    }),
  };
  const usage = {
    checkAndHold: jest.fn().mockResolvedValue({ holdId: "h" }),
    commit: jest.fn(),
    release: jest.fn(),
    assertAiBudget: jest.fn(),
    record: jest.fn(),
  };
  const compliance = {
    scrubOutput: async (v: string) => v,
    checkInput: jest.fn().mockReturnValue({ ok: true }),
  };
  const rag = {
    retrieve: jest.fn().mockResolvedValue([]),
    search: jest.fn().mockResolvedValue([]),
  };

  it("uses the tenant’s own latest persona when the request has no personaId", async () => {
    const prisma = {
      persona: {
        findFirst: jest.fn().mockResolvedValue({
          name: "Desk nerd",
          description: "Minimalist desks",
          config: { tone: "dry" },
        }),
      },
      content: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const service = new ContentPackService(
      ai as any,
      usage as any,
      compliance as any,
      rag as any,
      prisma as any,
    );
    const positioning = await (service as any).loadPositioning("t1", undefined);
    expect(prisma.persona.findFirst).toHaveBeenCalledTimes(1);
    const where = prisma.persona.findFirst.mock.calls[0][0].where;
    expect(where).toEqual({ tenant_id: "t1", is_system: false });
    expect(positioning.used.persona).toBe(true);
    expect(positioning.used.personaName).toBe("Desk nerd");
  });

  it("a tenant without its own persona still gets no persona (system templates are not applied)", async () => {
    const prisma = {
      persona: { findFirst: jest.fn().mockResolvedValue(null) },
      content: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const service = new ContentPackService(
      ai as any,
      usage as any,
      compliance as any,
      rag as any,
      prisma as any,
    );
    const positioning = await (service as any).loadPositioning("t1", undefined);
    expect(positioning.used.persona).toBe(false);
  });
});
