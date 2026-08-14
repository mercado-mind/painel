/*
 * ============================================
 * TEMPLATE INIT / CLUB
 * ============================================
 */

const planName =
  product.access_type === "club"
    ? "Mercado Mind Club"
    : "Mercado Mind Init";

const planShort =
  product.access_type === "club"
    ? "Club"
    : "Init";

subject =
  `Seu acesso ao ${planName} está liberado 🚀`;

html = `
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
    font-family:Arial, Helvetica, sans-serif;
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


      <!-- CONTENT -->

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
          Olá, <strong>${firstName}</strong>!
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
          ecossistema Mercado Mind e poderá acompanhar os
          conteúdos, encontros, orientações e discussões
          desenvolvidas para ajudar você a tomar decisões
          melhores dentro do Mercado Livre.
        </p>


        <!-- ACCESS CARD -->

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
            product.whatsapp_url
              ? `
                <div
                  style="
                    text-align:center;
                    margin-top:24px;
                  "
                >

                  <a
                    href="${product.whatsapp_url}"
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
              : ""
          }

        </div>


        <!-- NEXT STEP -->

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
            Recomendamos utilizar o mesmo nome usado na compra
            para facilitar sua identificação pela nossa equipe.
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


      <!-- FOOTER -->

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
