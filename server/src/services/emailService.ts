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
  // use o domínio onboarded do Resend temporariamente
  // private static readonly FROM =
  //   'Mercado Mind <onboarding@resend.dev>';

  // =====================================================
  // TEMPLATE BASE - SISTEMA ATUAL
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
            padding: 12px 24px;
            background-color: #0f172a;
            color: #ffffff;
            text-decoration: none;
            border-radius: 8px;
            font-weight: 600;
            margin-top: 24px;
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
  // 1. BOAS-VINDAS
  // =====================================================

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
        href="${process.env.FRONTEND_URL_HOMOLOGACAO_2 || process.env.FRONTEND_URL}/settings"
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
        está liberado. Agora você tem o poder total
        das nossas ferramentas exclusivas.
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
        href="${process.env.FRONTEND_URL_HOMOLOGACAO_2 || process.env.FRONTEND_URL}"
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
        href="${process.env.FRONTEND_URL_HOMOLOGACAO_2 || process.env.FRONTEND_URL}/settings"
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
        href="${process.env.FRONTEND_URL_HOMOLOGACAO_2 || process.env.FRONTEND_URL}/checkout"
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
  // 6. CONTA ML CONECTADA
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
        href="${process.env.FRONTEND_URL_HOMOLOGACAO_2 || process.env.FRONTEND_URL}"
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
  // 7. ACESSO DE ALUNO WHITE LABEL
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
        href="${process.env.FRONTEND_URL_HOMOLOGACAO_2 || process.env.FRONTEND_URL}/login"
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
        para acessar as 3 ferramentas
        (as 2 extensões e o painel).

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

  /*
   * Template exclusivo Kiwify.
   *
   * Mantemos o template antigo intacto para não alterar
   * os outros e-mails que já funcionam no sistema.
   */

  private static getKiwifyWelcomeTemplate(
    name: string,
    planName: string,
    planShort: string,
    whatsappUrl: string
  ) {
    const firstName =
      name?.trim()?.split(' ')[0] || 'Minder';

    return `
      <!DOCTYPE html>
      <html lang="pt-BR">

      <head>
        <meta charset="UTF-8">

        <meta
          name="viewport"
          content="width=device-width, initial-scale=1.0"
        >
      </head>

      <body
        style="
          margin:0;
          padding:0;
          background:#f3f6f9;
          font-family:'Segoe UI',Arial,Helvetica,sans-serif;
          color:#263445;
        "
      >

        <div
          style="
            width:100%;
            padding:40px 15px;
            box-sizing:border-box;
          "
        >

          <div
            style="
              max-width:600px;
              margin:0 auto;
              background:#ffffff;
              border-radius:18px;
              overflow:hidden;
              box-shadow:0 10px 35px rgba(15,23,42,0.08);
              border:1px solid #e8edf2;
            "
          >

            <!-- HEADER -->

            <div
              style="
                background:#0b1726;
                padding:38px 35px;
                text-align:center;
              "
            >

              <div
                style="
                  font-size:12px;
                  font-weight:700;
                  letter-spacing:3px;
                  color:#93a4b8;
                  margin-bottom:10px;
                "
              >
                MERCADO MIND
              </div>

              <div
                style="
                  font-size:27px;
                  line-height:1.25;
                  font-weight:800;
                  color:#ffffff;
                "
              >
                Seu acesso está liberado.
              </div>

              <div
                style="
                  margin-top:12px;
                  font-size:15px;
                  color:#cbd5e1;
                "
              >
                Bem-vindo ao ${planName}
              </div>

            </div>


            <!-- CONTEÚDO -->

            <div
              style="
                padding:42px 38px;
              "
            >

              <p
                style="
                  margin:0 0 20px;
                  font-size:17px;
                  line-height:1.65;
                  color:#263445;
                "
              >
                Olá,
                <strong>${firstName}</strong>!
              </p>


              <p
                style="
                  margin:0 0 20px;
                  font-size:16px;
                  line-height:1.75;
                  color:#475569;
                "
              >
                Seu pagamento foi confirmado e sua entrada no
                <strong style="color:#0b1726;">
                  ${planName}
                </strong>
                está oficialmente liberada.
              </p>


              <p
                style="
                  margin:0 0 30px;
                  font-size:16px;
                  line-height:1.75;
                  color:#475569;
                "
              >
                A partir de agora, você passa a fazer parte do
                ecossistema Mercado Mind e poderá acompanhar
                conteúdos, encontros, orientações e discussões
                desenvolvidas para ajudar você a tomar decisões
                melhores dentro do Mercado Livre.
              </p>


              <!-- CARD DE ACESSO -->

              <div
                style="
                  background:#f7f9fb;
                  border:1px solid #e3e8ee;
                  border-radius:14px;
                  padding:26px;
                  margin:0 0 30px;
                "
              >

                <div
                  style="
                    font-size:12px;
                    font-weight:800;
                    text-transform:uppercase;
                    letter-spacing:1.5px;
                    color:#64748b;
                    margin-bottom:8px;
                  "
                >
                  SEU ACESSO
                </div>


                <div
                  style="
                    font-size:21px;
                    font-weight:800;
                    color:#0b1726;
                    margin-bottom:10px;
                  "
                >
                  ${planName}
                </div>


                <p
                  style="
                    margin:0;
                    color:#64748b;
                    font-size:14px;
                    line-height:1.6;
                  "
                >
                  Entre na comunidade utilizando o botão abaixo
                  e comece sua jornada com a Mercado Mind.
                </p>


                ${
                  whatsappUrl
                    ? `
                      <div
                        style="
                          text-align:center;
                          margin-top:24px;
                        "
                      >

                        <a
                          href="${whatsappUrl}"
                          style="
                            display:block;
                            background:#0b1726;
                            color:#ffffff;
                            padding:16px 24px;
                            border-radius:9px;
                            text-decoration:none;
                            font-size:15px;
                            font-weight:700;
                            letter-spacing:0.2px;
                          "
                        >
                          ENTRAR NO ${planShort.toUpperCase()}
                        </a>

                      </div>
                    `
                    : ''
                }

              </div>


              <!-- PRÓXIMO PASSO -->

              <div
                style="
                  border-left:3px solid #0b1726;
                  padding:4px 0 4px 18px;
                  margin-bottom:30px;
                "
              >

                <div
                  style="
                    font-size:15px;
                    font-weight:700;
                    color:#0b1726;
                    margin-bottom:5px;
                  "
                >
                  O que fazer agora?
                </div>

                <div
                  style="
                    font-size:14px;
                    line-height:1.65;
                    color:#64748b;
                  "
                >
                  Entre na comunidade e se apresente.
                  Recomendamos utilizar o mesmo nome usado
                  na compra para facilitar sua identificação
                  pela nossa equipe.
                </div>

              </div>


              <p
                style="
                  margin:0;
                  font-size:15px;
                  line-height:1.7;
                  color:#475569;
                "
              >
                Nos vemos lá dentro.
                <br>

                <strong style="color:#0b1726;">
                  Equipe Mercado Mind
                </strong>
              </p>

            </div>


            <!-- RODAPÉ -->

            <div
              style="
                background:#f7f9fb;
                border-top:1px solid #e8edf2;
                padding:24px 35px;
                text-align:center;
              "
            >

              <div
                style="
                  font-size:11px;
                  font-weight:700;
                  letter-spacing:2px;
                  color:#94a3b8;
                  margin-bottom:7px;
                "
              >
                MERCADO MIND
              </div>

              <div
                style="
                  font-size:12px;
                  color:#94a3b8;
                  line-height:1.6;
                "
              >
                Este e-mail contém seu acesso oficial ao
                ${planName}.
                <br>
                Guarde-o para consultas futuras.
              </div>

            </div>

          </div>

        </div>

      </body>
      </html>
    `;
  }

  // =====================================================
  // 8. KIWIFY - MERCADO MIND INIT
  // =====================================================

  static async sendKiwifyInitWelcome(
    email: string,
    name: string,
    whatsappUrl: string
  ) {
    const planName =
      'Mercado Mind Init';

    const html =
      this.getKiwifyWelcomeTemplate(
        name,
        planName,
        'Init',
        whatsappUrl
      );

    return this.sendEmail({
      to: email,

      subject:
        'Seu acesso ao Mercado Mind Init está liberado 🚀',

      html
    });
  }

  // =====================================================
  // 9. KIWIFY - MERCADO MIND CLUB
  // =====================================================

  static async sendKiwifyClubWelcome(
    email: string,
    name: string,
    whatsappUrl: string
  ) {
    const planName =
      'Mercado Mind Club';

    const html =
      this.getKiwifyWelcomeTemplate(
        name,
        planName,
        'Club',
        whatsappUrl
      );

    return this.sendEmail({
      to: email,

      subject:
        'Seu acesso ao Mercado Mind Club está liberado 🚀',

      html
    });
  }
}
