import express from "express";
import { randomUUID } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import { FieldControlClient } from "./fieldControlClient.js";

const PORT = process.env.PORT || 3000;
// A chave de API do Field Control é lida do ambiente por padrão (mesma
// chave para todos que usarem este servidor). Se preferir permitir uma
// chave por usuário, veja o comentário em getApiKeyFromRequest() abaixo.
const DEFAULT_API_KEY = process.env.FIELD_CONTROL_API_KEY;

// Proteção de acesso: o endpoint MCP só responde num caminho secreto,
// definido pela variável de ambiente MCP_SECRET (mínimo 32 caracteres).
const MCP_SECRET = process.env.MCP_SECRET;
if (!MCP_SECRET || MCP_SECRET.length < 32 || !/^[A-Za-z0-9_-]+$/.test(MCP_SECRET)) {
  console.error("MCP_SECRET ausente, curta (mínimo 32) ou com caracteres inválidos (use letras, números, - ou _). Servidor não iniciado.");
  process.exit(1);
}
const MCP_PATH = `/mcp-${MCP_SECRET}`;

function getApiKeyFromRequest(req) {
  // Opção simples: todos usam a mesma chave (definida na variável de ambiente
  // do servidor). Se quiser permitir que cada usuário use sua própria chave,
  // troque para ler de um header, ex:
  //   return req.header("X-FieldControl-Api-Key") || DEFAULT_API_KEY;
  return DEFAULT_API_KEY;
}

function buildServer(apiKey) {
  const client = new FieldControlClient(apiKey);
  const server = new McpServer({
    name: "fieldcontrol-mcp",
    version: "1.0.0",
  });

  const asText = (data) => ({
    content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
  });
  const asError = (err) => ({
    content: [
      {
        type: "text",
        text: `Erro ao chamar a API do Field Control: ${err.message}`,
      },
    ],
    isError: true,
  });

  // ---------- Clientes ----------
  server.tool(
    "listar_clientes",
    "Lista clientes cadastrados no Field Control, com filtro opcional por nome/CPF-CNPJ.",
    {
      name: z.string().optional().describe("Filtrar por nome do cliente"),
      documentNumber: z.string().optional().describe("Filtrar por CPF/CNPJ (somente números)"),
      archived: z.boolean().optional(),
      limit: z.number().int().min(1).max(100).optional(),
      offset: z.number().int().min(0).optional(),
    },
    async (args) => {
      try {
        return asText(await client.listCustomers(args));
      } catch (e) {
        return asError(e);
      }
    }
  );

  server.tool(
    "obter_cliente",
    "Recupera um cliente do Field Control pelo id.",
    { id: z.string() },
    async ({ id }) => {
      try {
        return asText(await client.getCustomer(id));
      } catch (e) {
        return asError(e);
      }
    }
  );

  // (criar_cliente removido: modo somente leitura)

  // ---------- Colaboradores ----------
  server.tool(
    "listar_colaboradores",
    "Lista os colaboradores (técnicos de campo) cadastrados no Field Control.",
    {
      name: z.string().optional(),
      email: z.string().optional(),
      limit: z.number().int().min(1).max(100).optional(),
      offset: z.number().int().min(0).optional(),
    },
    async (args) => {
      try {
        return asText(await client.listEmployees(args));
      } catch (e) {
        return asError(e);
      }
    }
  );

  server.tool(
    "rastreamento_colaboradores",
    "Retorna a última geolocalização conhecida de cada colaborador em campo.",
    {},
    async () => {
      try {
        return asText(await client.getEmployeesTracking());
      } catch (e) {
        return asError(e);
      }
    }
  );

  // ---------- Serviços (tipos de atividade) ----------
  server.tool(
    "listar_servicos",
    "Lista os tipos de serviço/atividade (ex: instalação, manutenção) cadastrados.",
    {
      name: z.string().optional(),
      archived: z.boolean().optional(),
      limit: z.number().int().min(1).max(100).optional(),
      offset: z.number().int().min(0).optional(),
    },
    async (args) => {
      try {
        return asText(await client.listServices(args));
      } catch (e) {
        return asError(e);
      }
    }
  );

  // ---------- Solicitações de serviço (tickets) ----------
  server.tool(
    "listar_solicitacoes",
    "Lista solicitações de serviço (tickets/chamados) recebidas.",
    {
      name: z.string().optional(),
      limit: z.number().int().min(1).max(100).optional(),
      offset: z.number().int().min(0).optional(),
    },
    async (args) => {
      try {
        return asText(await client.listTickets(args));
      } catch (e) {
        return asError(e);
      }
    }
  );

  // (criar_solicitacao removido: modo somente leitura)

  // ---------- Ordens de serviço ----------
  server.tool(
    "listar_ordens_de_servico",
    "Lista ordens de serviço (OS), com filtro opcional por identificador.",
    {
      identifier: z.string().optional(),
      limit: z.number().int().min(1).max(100).optional(),
      offset: z.number().int().min(0).optional(),
      sort: z.string().optional().describe('Ex: "created_at" ou "-created_at"'),
    },
    async (args) => {
      try {
        return asText(await client.listOrders(args));
      } catch (e) {
        return asError(e);
      }
    }
  );

  server.tool(
    "obter_ordem_de_servico",
    "Recupera uma ordem de serviço pelo id, incluindo detalhes completos.",
    { id: z.string() },
    async ({ id }) => {
      try {
        return asText(await client.getOrder(id));
      } catch (e) {
        return asError(e);
      }
    }
  );

  server.tool(
    "listar_atividades_da_os",
    "Lista as atividades (visitas agendadas) de uma ordem de serviço.",
    { orderId: z.string() },
    async ({ orderId }) => {
      try {
        return asText(await client.listOrderTasks(orderId));
      } catch (e) {
        return asError(e);
      }
    }
  );

  server.tool(
    "listar_comentarios_da_os",
    "Lista os comentários registrados em uma ordem de serviço.",
    { orderId: z.string() },
    async ({ orderId }) => {
      try {
        return asText(await client.listOrderComments(orderId));
      } catch (e) {
        return asError(e);
      }
    }
  );

  server.tool(
    "listar_materiais_da_os",
    "Lista os materiais utilizados em uma ordem de serviço.",
    { orderId: z.string() },
    async ({ orderId }) => {
      try {
        return asText(await client.listOrderMaterials(orderId));
      } catch (e) {
        return asError(e);
      }
    }
  );

  server.tool(
    "listar_formularios_da_os",
    "Lista os formulários respondidos em uma ordem de serviço.",
    { orderId: z.string() },
    async ({ orderId }) => {
      try {
        return asText(await client.listOrderForms(orderId));
      } catch (e) {
        return asError(e);
      }
    }
  );

  // ---------- Atividades avulsas ----------
  server.tool(
    "listar_atividades",
    "Lista atividades (visitas) por data de criação.",
    {
      createdAt: z.string().optional().describe("Formato AAAA-MM-DD"),
      limit: z.number().int().min(1).max(100).optional(),
      offset: z.number().int().min(0).optional(),
    },
    async (args) => {
      try {
        return asText(await client.listTasks(args));
      } catch (e) {
        return asError(e);
      }
    }
  );

  // ---------- Equipamentos ----------
  server.tool(
    "listar_equipamentos",
    "Lista equipamentos cadastrados, com filtro opcional por número de série ou cliente.",
    {
      number: z.string().optional(),
      customerId: z.string().optional(),
      limit: z.number().int().min(1).max(100).optional(),
      offset: z.number().int().min(0).optional(),
    },
    async (args) => {
      try {
        return asText(await client.listEquipments(args));
      } catch (e) {
        return asError(e);
      }
    }
  );

  // ---------- Formulário completo (com respostas e links das fotos) ----------
  server.tool(
    "obter_formulario_da_os",
    "Recupera um formulário respondido de uma OS com todas as perguntas e respostas " +
      "(forma de pagamento, checklist, observações, assinatura e links das fotos). " +
      "Use os ids retornados por listar_formularios_da_os.",
    {
      orderId: z.string().describe("id da OS"),
      formId: z.string().describe("id do formulário"),
    },
    async ({ orderId, formId }) => {
      try {
        const form = await client.raw({
          method: "GET",
          path: `/orders/${orderId}/forms/${formId}`,
        });
        // Enxuga a resposta: tira a lista de opções, que é longa e não ajuda.
        if (form && Array.isArray(form.questions)) {
          form.questions = form.questions.map(({ options, ...q }) => q);
        }
        return asText(form);
      } catch (e) {
        return asError(e);
      }
    }
  );

  // ---------- Ver fotos dos formulários ----------
  const FOTO_PREFIXO = "https://s3.amazonaws.com/attachments.fieldcontrol.com.br/";
  const FOTO_MAX_BYTES = 4.5 * 1024 * 1024;

  server.tool(
    "ver_foto",
    "Baixa e mostra fotos anexadas nas OS do Field Control (telhado, aterramento, conexão CA, " +
      "multímetro, comprovante, assinatura etc.). Recebe os links que aparecem nas respostas " +
      "dos formulários (obter_formulario_da_os). Até 4 fotos por chamada.",
    {
      urls: z
        .array(z.string())
        .min(1)
        .max(4)
        .describe("Links das fotos (começam com " + FOTO_PREFIXO + ")"),
    },
    async ({ urls }) => {
      const content = [];
      for (const url of urls) {
        if (!url.startsWith(FOTO_PREFIXO)) {
          content.push({ type: "text", text: `Link recusado (não é anexo do Field Control): ${url}` });
          continue;
        }
        try {
          const res = await fetch(url);
          if (!res.ok) {
            content.push({ type: "text", text: `Não consegui baixar (${res.status}): ${url}` });
            continue;
          }
          const tipo = (res.headers.get("content-type") || "").split(";")[0].trim();
          const buf = Buffer.from(await res.arrayBuffer());
          if (buf.length > FOTO_MAX_BYTES) {
            content.push({ type: "text", text: `Arquivo grande demais (${(buf.length / 1048576).toFixed(1)} MB) para mostrar: ${url}` });
            continue;
          }
          let mimeType = tipo;
          if (!mimeType.startsWith("image/")) {
            if (/\.jpe?g$/i.test(url)) mimeType = "image/jpeg";
            else if (/\.png$/i.test(url)) mimeType = "image/png";
            else if (/\.webp$/i.test(url)) mimeType = "image/webp";
          }
          if (mimeType.startsWith("image/")) {
            content.push({ type: "text", text: `Foto: ${url}` });
            content.push({ type: "image", data: buf.toString("base64"), mimeType });
          } else {
            content.push({ type: "text", text: `Arquivo não é imagem (${tipo || "tipo desconhecido"}), abra pelo link: ${url}` });
          }
        } catch (e) {
          content.push({ type: "text", text: `Erro ao baixar ${url}: ${e.message}` });
        }
      }
      return { content };
    }
  );

  // ---------- Fallback genérico ----------
  server.tool(
    "chamada_generica",
    "Faz uma consulta (somente leitura) a qualquer endpoint documentado da API do Field Control " +
      "(use apenas se nenhuma outra ferramenta cobrir o que você precisa). " +
      "Consulte https://developers.fieldcontrol.com.br/ para endpoints e payloads.",
    {
      method: z.enum(["GET"]).describe("Somente leitura: apenas GET é permitido"),
      path: z.string().describe('Ex: "/products-services" ou "/orders/ID/comments"'),
      query: z.record(z.string()).optional(),
      body: z.record(z.any()).optional(),
    },
    async ({ method, path, query, body }) => {
      try {
        return asText(await client.raw({ method, path, query, body }));
      } catch (e) {
        return asError(e);
      }
    }
  );

  return server;
}

const app = express();
app.use(express.json());
app.use((req, res, next) => {
  console.log(
    `[req] ${new Date().toISOString()} ${req.method} ${req.path.startsWith(MCP_PATH) ? "/mcp-[secreto]" : req.path} session=${req.header(
      "mcp-session-id"
    )}`
  );
  next();
});

// Guarda os transportes ativos por sessionId, para que initialize (POST),
// as chamadas seguintes (POST tools/list, tools/call, etc.) e o stream de
// notificações (GET) usem a MESMA sessão/instância de servidor MCP.
const transports = {};

async function handleMcpRequest(req, res) {
  try {
    const sessionId = req.header("mcp-session-id");
    const isInitializeRequest = req.body && req.body.method === "initialize";

    let transport;

    if (sessionId && transports[sessionId]) {
      transport = transports[sessionId];
    } else if (!sessionId && isInitializeRequest) {
      const apiKey = getApiKeyFromRequest(req);
      const server = buildServer(apiKey);
      transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID(),
        onsessioninitialized: (newSessionId) => {
          transports[newSessionId] = transport;
        },
      });
      transport.onclose = () => {
        if (transport.sessionId) {
          delete transports[transport.sessionId];
        }
      };
      await server.connect(transport);
    } else {
      // Sessão informada mas desconhecida por este processo (ex: o servidor
      // reiniciou/redeployou e perdeu a sessão em memória) e a requisição
      // não é um initialize. Respondemos com erro para o cliente reconectar.
      res.status(400).json({
        jsonrpc: "2.0",
        error: {
          code: -32000,
          message:
            "Sessão MCP inválida ou expirada (o servidor provavelmente reiniciou). Reconecte o conector.",
        },
        id: req.body?.id ?? null,
      });
      return;
    }

    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error("Erro no /mcp:", err);
    if (!res.headersSent) {
      res.status(500).json({ error: "internal_error", message: err.message });
    }
  }
}

// POST: initialize e chamadas de ferramentas/mensagens
app.post(MCP_PATH, handleMcpRequest);

// GET: stream de notificações do servidor para uma sessão já existente
app.get(MCP_PATH, handleMcpRequest);

// DELETE: encerramento explícito de sessão
app.delete(MCP_PATH, handleMcpRequest);

app.get("/", (_req, res) => {
  res.send("OK");
});

app.listen(PORT, () => {
  console.log(`Field Control MCP server ouvindo na porta ${PORT}`);
});
