import { Resend } from 'resend';

const resend = new Resend(process.env.RESEND_APIKEY);

interface EmailParams {
  to: string;
  subject: string;
  html: string;
}

export class EmailService {
  private static readonly FROM =
    'Mercado Mind <contato@mercadomind.com.br>';

  // Se você não tiver um domínio verificado no Resend,
  // use temporariamente:
  // private static readonly FROM =
  //   'Mercado Mind <onboarding@resend.dev>';

  // =====================================================
  // TEMPLATE BASE
  // =====================================================

  private static getBaseTemplate(
    content: string,
    title: string
  ) {
    return `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">

        <style>
          body {
            font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
            line-height: 1.6;
            color: #334155;
            margin: 0;
            padding: 0;
            background-color: #f8fafc;
          }

          .container {
            max-width: 600px;
            margin: 40px auto;
            background: #ffffff;
            border-radius: 16px;
            overflow: hidden;
            box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1);
          }

          .header {
            background: #0f172a;
            padding: 40px 20px;
            text-align: center;
          }

          .header h1 {
            color: #ffffff;
            margin: 0;
            font-size: 24px;
            font-weight: 800;
            letter-spacing: -0.025em;
          }

          .content {
            padding: 40px;
          }

          .footer {
            background: #f1f5f9;
            padding: 20px;
            text-align: center;
            font-size: 12px;
            color: #64748b;
          }

          .button {
            display: inline-block;
            padding: 13px 24px;
            background-color: #0f172a;
            color: #ffffff !important;
            text-decoration: none;
            border-radius: 8px;
            font-weight: 600;
            margin-top: 16px;
          }

          .button-secondary {
            display: inline-block;
            padding: 13px 24px;
            background-color: #334155;
            color: #ffffff !important;
            text-decoration: none;
            border-radius: 8px;
            font-weight: 600;
            margin-top: 12px;
          }

          .benefit {
            display: flex;
            align-items: center;
            margin-bottom: 12px;
          }

          .benefit-icon {
            margin-right: 12px;
            color: #10b981;
          }

          .highlight {
            color: #0f172a;
            font-weight: 700;
          }

          .access-box {
            background: #f8fafc;
            border: 1px solid #e2e8f0;
            padding: 20px;
            border-radius: 12px;
            margin: 24px 0;
          }

          .notice {
            background: #eff6ff;
            border: 1px solid #dbeafe;
            color: #1e40af;
            padding: 15px;
            border-radius: 8px;
            margin-top: 24px;
          }

          @media (max-width: 600px) {
            .container {
              margin: 0;
              border-radius: 0;
            }

            .content {
              padding: 28px 20px;
            }
          }
        </style>
      </head>

      <body>
        <div class="container">

          <div class="header">
            <h1>MERCADO MIND</h1>
          </div>

          <div class="content">
            <h2 style="color: #0f172a; margin-top: 0;">
              ${title}
            </h2>

            ${content}
          </div>

          <div class="footer">
            &copy; ${new Date().getFullYear()} Mercado Mind.
            Todos os direitos reservados.
            <br>
            Transformando sua gestão no Mercado Livre.
          </div>

        </div>
      </body>
      </html>
    `;
  }

  // =====================================================
  // ENVIO BASE
  // =====================================================

  static async sendEmail({
    to,
    subject,
    html
  }: EmailParams) {
    try {
      const { data, error } =
        await resend.emails.send({
          from: this.FROM,
          to,
          subject,
          html
        });

      if (error) {
        console.error(
          '[EmailService] Erro ao enviar e-mail:',
          error
        );

        return {
          success: false,
          error
        };
      }

      return {
        success: true,
        data
      };

    } catch (error) {
      console.error(
        '[EmailService] Erro inesperado:',
        error
      );

      return {
        success: false,
        error
      };
    }
  }

  // =====================================================
  // SISTEMA ATUAL
  // =====================================================

  // 1. Boas-vindas

  static async sendWelcomeEmail(
    email: string,
    name: string
  ) {
    const title =
      `Bem-vindo a bordo, ${name}! 🚀`;

    const content = `
      <p>Olá, tudo bem?</p>

      <p>
        É um prazer ter você no
        <span class="highlight">Mercado Mind</span>.
        Você acaba de dar o primeiro passo para
        profissionalizar sua operação no Mercado Livre.
      </p>

      <p>
        Com sua conta gratuita, você já pode começar
        a explorar nosso painel e conectar sua primeira conta.
      </p>

      <div style="margin-top: 30px;">
        <p class="highlight">
          O que fazer agora?
        </p>

        <ul style="padding-left: 20px;">
          <li>
            Conecte sua conta do Mercado Livre nas Configurações.
          </li>

          <li>
            Explore seus anúncios e veja o potencial de precificação.
          </li>

          <li>
            Acompanhe suas métricas em tempo real.
          </li>
        </ul>
      </div>

      <a
        href="${process.env.FRONTEND_URL}/settings"
        class="button"
      >
        Acessar Meu Painel
      </a>
    `;

    return this.sendEmail({
      to: email,
      subject: 'Bem-vindo ao Mercado Mind! 🧠',
      html: this.getBaseTemplate(
        content,
        title
      )
    });
  }

  // =====================================================
  // 2. ASSINATURA CONFIRMADA
  // =====================================================

  static async sendSubscriptionConfirmed(
    email: string,
    name: string
  ) {
    const title =
      `Você agora é PRO! 💎`;

    const content = `
      <p>Parabéns, ${name}!</p>

      <p>
        Seu pagamento foi confirmado e seu acesso
        <span class="highlight">PRO</span>
        está liberado.
      </p>

      <div
        style="
          background: #f8fafc;
          padding: 20px;
          border-radius: 12px;
          margin: 20px 0;
        "
      >
        <p style="margin: 0; font-weight: 600;">
          Suas novas vantagens:
        </p>

        <ul style="margin: 10px 0 0 0; padding-left: 20px;">
          <li>Anúncios Ilimitados na base</li>
          <li>Precificação Dinâmica em Tempo Real</li>
          <li>Alertas gerais da conta</li>
          <li>Robô 24/7</li>
        </ul>
      </div>

      <p>
        Vamos extrair o máximo de lucro da sua conta hoje?
      </p>

      <a
        href="${process.env.FRONTEND_URL}"
        class="button"
      >
        Ir para o Dashboard
      </a>
    `;

    return this.sendEmail({
      to: email,
      subject: 'Sua assinatura PRO está ativa! 🚀',
      html: this.getBaseTemplate(
        content,
        title
      )
    });
  }

  // =====================================================
  // 3. PAGAMENTO PENDENTE
  // =====================================================

  static async sendPaymentFailed(
    email: string,
    name: string,
    expiryDate: string
  ) {
    const title =
      `Ops! Tivemos um problema com seu pagamento ⚠️`;

    const content = `
      <p>Olá, ${name}.</p>

      <p>
        Notamos que a sua última tentativa de cobrança
        não foi processada com sucesso.
      </p>

      <div
        style="
          border-left: 4px solid #ef4444;
          padding: 10px 20px;
          background: #fee2e2;
          color: #991b1b;
          margin: 20px 0;
        "
      >
        <strong>Fique tranquilo:</strong>

        Mantivemos seu acesso PRO liberado por um
        <span class="highlight">
          período de carência de 5 dias
        </span>
        para que sua operação não pare.
      </div>

      <p>
        Para evitar o bloqueio automático após esse prazo,
        por favor, verifique seus dados de pagamento:
      </p>

      <ul style="padding-left: 20px;">
        <li>Cartão com limite insuficiente</li>
        <li>Cartão expirado</li>
        <li>Bloqueio de segurança do banco</li>
      </ul>

      <p>
        Seu acesso garantido vai até:
        <span class="highlight">
          ${expiryDate}
        </span>
      </p>

      <a
        href="${process.env.FRONTEND_URL}/settings"
        class="button"
      >
        Atualizar Cartão agora
      </a>
    `;

    return this.sendEmail({
      to: email,
      subject:
        'IMPORTANTE: Problema no faturamento (Mercado Mind)',
      html: this.getBaseTemplate(
        content,
        title
      )
    });
  }

  // =====================================================
  // 4. ASSINATURA CANCELADA
  // =====================================================

  static async sendSubscriptionCancelled(
    email: string,
    name: string,
    accessUntil: string
  ) {
    const title =
      `Confirmação de Cancelamento`;

    const content = `
      <p>Olá, ${name}.</p>

      <p>
        Conforme sua solicitação,
        a renovação automática da sua assinatura
        foi interrompida.
      </p>

      <p>
        Você continuará com acesso total às ferramentas
        <span class="highlight">PRO</span>
        até o dia
        <span class="highlight">
          ${accessUntil}
        </span>.
      </p>

      <p>
        Após essa data,
        sua conta retornará ao plano Free automaticamente.
      </p>

      <div
        style="
          margin-top: 30px;
          text-align: center;
          border-top: 1px solid #e2e8f0;
          padding-top: 20px;
        "
      >
        <p
          style="
            font-size: 14px;
            color: #64748b;
          "
        >
          Mudou de ideia?
          Você pode reativar seu plano a qualquer momento
          nas configurações.
        </p>
      </div>
    `;

    return this.sendEmail({
      to: email,
      subject:
        'Sua renovação foi cancelada 🧠',
      html: this.getBaseTemplate(
        content,
        title
      )
    });
  }

  // =====================================================
  // 5. ACESSO ENCERRADO
  // =====================================================

  static async sendAccessExpired(
    email: string,
    name: string
  ) {
    const title =
      `Sentiremos sua falta no time PRO! 😢`;

    const content = `
      <p>Olá, ${name}.</p>

      <p>
        Seu período de acesso PRO chegou ao fim
        e sua conta agora está no plano
        <span class="highlight">Free</span>.
      </p>

      <p>
        Suas ferramentas avançadas de precificação
        e monitoramento foram desativadas,
        mas seus dados continuam seguros aqui.
      </p>

      <p>
        Sua operação está crescendo e o Mercado Mind
        quer continuar sendo seu braço direito.
      </p>

      <a
        href="${process.env.FRONTEND_URL}/checkout"
        class="button"
      >
        Reativar Meu Plano PRO
      </a>
    `;

    return this.sendEmail({
      to: email,
      subject:
        'Seu acesso ao Mercado Mind expirou',
      html: this.getBaseTemplate(
        content,
        title
      )
    });
  }

  // =====================================================
  // 6. CONTA MERCADO LIVRE CONECTADA
  // =====================================================

  static async sendMLAccountConnected(
    email: string,
    name: string,
    mlAccountName: string
  ) {
    const title =
      `Integração realizada com sucesso! 🔗`;

    const content = `
      <p>Olá, ${name}.</p>

      <p>
        A conta
        <span class="highlight">
          ${mlAccountName}
        </span>
        do Mercado Livre foi conectada
        com sucesso ao seu painel.
      </p>

      <p>
        Nossos robôs já estão sincronizando seus anúncios
        e preparando seus primeiros relatórios de métricas.
      </p>

      <p>
        Em alguns minutos,
        tudo estará pronto para você começar a gerenciar.
      </p>

      <a
        href="${process.env.FRONTEND_URL}"
        class="button"
      >
        Ver Meus Anúncios
      </a>
    `;

    return this.sendEmail({
      to: email,
      subject:
        'CONECTADO: Mercado Livre + Mercado Mind 🧠',
      html: this.getBaseTemplate(
        content,
        title
      )
    });
  }

  // =====================================================
  // 7. ACESSO ALUNO WHITE LABEL
  // =====================================================

  static async sendCourseStudentWelcomeEmail(
    email: string,
    name: string,
    password: string
  ) {
    const title =
      `Vip liberado! Bem-vindo(a) 🎓`;

    const content = `
      <p>Olá, ${name}!</p>

      <p>
        Seu pagamento foi confirmado e seu acesso exclusivo
        ao painel
        <span class="highlight">
          Mercado Mind
        </span>
        como Aluno acaba de ser liberado.
      </p>

      <p>
        Aqui estão as suas credenciais de acesso seguro:
      </p>

      <div
        style="
          background: #f8fafc;
          padding: 20px;
          border-radius: 12px;
          margin: 20px 0;
          border-left: 4px solid #0f172a;
        "
      >
        <p
          style="
            margin: 0;
            font-family: monospace;
            font-size: 16px;
          "
        >
          <strong>E-mail:</strong>
          ${email}
        </p>

        <p
          style="
            margin: 10px 0 0 0;
            font-family: monospace;
            font-size: 16px;
          "
        >
          <strong>Senha:</strong>
          ${password}
        </p>
      </div>

      <p>
        ⚠️ Recomendamos fortemente que você altere
        essa senha temporária no seu primeiro acesso
        através das Configurações.
      </p>

      <a
        href="${process.env.FRONTEND_URL}/login"
        class="button"
      >
        Acessar Meu Painel
      </a>

      <div
        style="
          margin-top: 30px;
          border-top: 1px solid #e2e8f0;
          padding-top: 20px;
        "
      >

        <p class="highlight">
          🚀 Ferramentas Incluídas:
        </p>

        <p>
          Além do painel,
          você também tem acesso a estas ferramentas exclusivas:
        </p>

        <div
          style="
            margin: 20px 0;
            background: #f8fafc;
            padding: 15px;
            border-radius: 12px;
          "
        >
          <p style="margin: 0;">
            <strong>
              MM - Extrator de Leads
            </strong>
          </p>

          <a
            href="https://chromewebstore.google.com/detail/eniafaghakfclhoekcinkhckjkhddhja?utm_source=item-share-cb"
            class="button"
            style="margin-top: 10px;"
          >
            Instalar Extrator de Leads
          </a>
        </div>

        <div
          style="
            margin: 20px 0;
            background: #f8fafc;
            padding: 15px;
            border-radius: 12px;
          "
        >
          <p style="margin: 0;">
            <strong>
              Mindx - Pesquisa de mercado
            </strong>
          </p>

          <a
            href="https://chromewebstore.google.com/detail/laoeagklelhmnpobpdlgnpffplcflilm?utm_source=item-share-cb"
            class="button"
            style="margin-top: 10px;"
          >
            Instalar Mindx
          </a>
        </div>
      </div>

      <p
        style="
          background: #eff6ff;
          padding: 15px;
          border-radius: 8px;
          border: 1px solid #dbeafe;
          color: #1e40af;
          margin-top: 25px;
        "
      >
        <strong>📢 Importante:</strong>

        O e-mail que você cadastrou ao comprar
        (<strong>${email}</strong>)
        é o mesmo que você utilizará
        para acessar as 3 ferramentas.
      </p>
    `;

    return this.sendEmail({
      to: email,
      subject:
        'Seu acesso VIP ao Mercado Mind chegou! 🚀',
      html: this.getBaseTemplate(
        content,
        title
      )
    });
  }

  // =====================================================
  // KIWIFY
  // =====================================================


  // =====================================================
  // 8. KIWIFY - MERCADO MIND INIT
  // =====================================================

  static async sendKiwifyInitWelcome(
    email: string,
    name: string,
    whatsappUrl: string
  ) {
    const firstName =
      name?.trim()?.split(' ')[0] || 'Minder';

    const title =
      `Seu acesso ao Mercado Mind Init está liberado! 🚀`;

    const content = `
      <p>
        Olá, <strong>${firstName}</strong>!
      </p>

      <p>
        Seu pagamento foi confirmado e sua entrada na
        <span class="highlight">
          Mercado Mind Init
        </span>
        está liberada.
      </p>

      <p>
        A partir de agora,
        você já pode entrar na comunidade e começar
        a acompanhar os conteúdos e orientações.
      </p>

      <div class="access-box">

        <p
          style="
            margin-top: 0;
            font-weight: 700;
            color: #0f172a;
          "
        >
          Seu próximo passo:
        </p>

        <p>
          Entre agora no grupo da Mercado Mind Init
          através do botão abaixo.
        </p>

        <a
          href="${whatsappUrl}"
          class="button"
        >
          Entrar na Mercado Mind Init
        </a>

      </div>

      <p>
        Recomendamos entrar utilizando o mesmo nome
        utilizado na compra para facilitar sua identificação.
      </p>

      <div class="notice">
        <strong>Importante:</strong>
        guarde este e-mail.
        Ele contém seu acesso oficial à comunidade.
      </div>
    `;

    return this.sendEmail({
      to: email,

      subject:
        'Seu acesso à Mercado Mind Init está liberado 🚀',

      html: this.getBaseTemplate(
        content,
        title
      )
    });
  }


  // =====================================================
  // 9. KIWIFY - MERCADO MIND CLUB
  // =====================================================

  static async sendKiwifyClubWelcome(
    email: string,
    name: string,
    whatsappUrl: string,
    discordUrl: string
  ) {
    const firstName =
      name?.trim()?.split(' ')[0] || 'Minder';

    const title =
      `Bem-vindo ao Mercado Mind Club! 🚀`;

    const content = `
      <p>
        Olá, <strong>${firstName}</strong>!
      </p>

      <p>
        Seu pagamento foi confirmado e seu acesso ao
        <span class="highlight">
          Mercado Mind Club
        </span>
        está liberado.
      </p>

      <p>
        Agora você já pode entrar nos canais exclusivos
        e começar a aproveitar sua participação na comunidade.
      </p>

      <div class="access-box">

        <p
          style="
            margin-top: 0;
            font-weight: 700;
            color: #0f172a;
          "
        >
          1. Entre no grupo da comunidade
        </p>

        <p>
          Utilize o botão abaixo para acessar
          o grupo do Mercado Mind Club.
        </p>

        <a
          href="${whatsappUrl}"
          class="button"
        >
          Entrar no Mercado Mind Club
        </a>

      </div>


      <div class="access-box">

        <p
          style="
            margin-top: 0;
            font-weight: 700;
            color: #0f172a;
          "
        >
          2. Entre no Discord
        </p>

        <p>
          O Discord é o seu segundo canal de acesso
          dentro do Mercado Mind Club.
        </p>

        <a
          href="${discordUrl}"
          class="button-secondary"
        >
          Acessar Discord
        </a>

      </div>

      <p>
        Recomendamos entrar nos canais utilizando
        o mesmo nome utilizado na compra para facilitar
        sua identificação.
      </p>

      <div class="notice">
        <strong>Importante:</strong>
        guarde este e-mail.
        Aqui estão seus links oficiais de acesso
        ao Mercado Mind Club.
      </div>
    `;

    return this.sendEmail({
      to: email,

      subject:
        'Seu acesso ao Mercado Mind Club está liberado 🚀',

      html: this.getBaseTemplate(
        content,
        title
      )
    });
  }
}
