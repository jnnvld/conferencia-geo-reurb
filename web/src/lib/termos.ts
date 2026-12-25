/** Mude a versão quando o texto mudar de verdade: todos precisam aceitar de novo no próximo acesso. */
export const VERSAO_TERMOS = '1.1', DATA_TERMOS = '25/12/2026', ACEITE = 'Aceitou os termos';
/** Contato e responsável, públicos por decisão de quem mantém o site. */
export const SUPORTE = 'suportegeoreurb@gmail.com', RESPONSAVEL = 'Jonnivaldo Silva dos Santos';
export const RESUMO = [
  'O site está em desenvolvimento e pode conter erros.',
  'Você responde pelos dados que envia e pela conferência final.',
  'O PDF e o texto da certidão ficam no seu aparelho; os dados conferidos vão para o histórico.',
  'O administrador vê o histórico de todos.',
  'O uso pode passar a ser pago, com aviso antes. Nada é cobrado sem você concordar.'];
export const TERMOS: [string, string[]][] = [
  ['1. O que é o site', ['O Conferência Geo REURB lê certidões, memoriais e arquivos de coordenadas, aponta inconsistências e gera desenhos, plantas, memoriais e relatórios de apoio à regularização fundiária.', 'O acesso é pessoal e criado pelo administrador. Não compartilhe a sua senha: o que for feito com a sua conta fica registrado em seu nome.']],
  ['2. Site em desenvolvimento', ['O site ainda está em desenvolvimento. Funções podem mudar, falhar, ficar fora do ar ou ser retiradas. Guarde cópia dos arquivos importantes: o histórico não substitui o seu próprio arquivo.']],
  ['3. Sua responsabilidade', ['Você se responsabiliza pelos documentos e dados que coloca no site, por ter autorização ou outro fundamento legal para usá-los e pela conferência do resultado antes de usar, assinar, protocolar ou entregar.', 'A leitura automática pode errar números, nomes e confrontantes. Os arquivos gerados são material de apoio: não substituem a análise do profissional habilitado, a ART, RRT ou TRT, o levantamento de campo nem a decisão do cartório ou do município.', 'Ao usar "Gerar como está", você sabe que as inconsistências apontadas continuam nos arquivos.']],
  ['4. Limite de responsabilidade', ['Dentro do que a lei permite, o responsável pelo site não responde por prejuízos causados por dados errados ou incompletos enviados pelo usuário, por falta de conferência ou por uso dos arquivos fora da finalidade deles. Nada aqui retira direitos que a lei garante a você.']],
  ['5. Dados pessoais (LGPD, Lei 13.709/2018)', [
    'Quem responde: ' + RESPONSAVEL + ', responsável pelo site (contato: ' + SUPORTE + '), decide como são tratados os dados da sua conta e do histórico. Quando você trata dados de outras pessoas, como proprietários e confrontantes, você ou a instituição para a qual trabalha também responde por esse uso.',
    'O que não sai do aparelho: o PDF, a foto e o texto completo da certidão. A leitura é feita no seu navegador.',
    'O que é enviado e guardado: seu nome, e-mail e senha (protegida por código, sem que alguém possa lê-la); nome do arquivo, matrícula, imóvel, coordenadas, medidas, confrontantes, dados preenchidos para a planta e o memorial, correções, arquivos gerados e datas das ações. O site procura e oculta números de CPF, mas pode não reconhecer todos. Os servidores também registram dados técnicos do acesso, como o endereço IP.',
    'Para que: dar acesso, manter o seu histórico, permitir baixar de novo os arquivos, dar suporte, proteger o site e registrar quem fez o quê. O tratamento se apoia na execução destes termos, no interesse legítimo de segurança e registro e, quando houver, em obrigação legal.',
    'Quem vê: você vê o seu histórico; os administradores veem o de todos. Os dados não são vendidos.',
    'Onde ficam: o banco de dados é do Supabase, em servidor em São Paulo, e as páginas são do GitHub. Essas empresas podem tratar dados técnicos fora do Brasil. Se você ligar um mapa ou abrir um link de mapa, o serviço escolhido (OpenStreetMap ou Google) recebe a posição consultada e o seu IP, conforme as regras dele. A busca de rua e CEP usa o cadastro do IBGE guardado no site e não envia nada.',
    'Por quanto tempo: enquanto a conta existir ou até o administrador excluir o registro, salvo quando a lei exigir guardar por mais tempo.',
    'Seus direitos: confirmar o tratamento, acessar, corrigir, pedir cópia, bloqueio ou exclusão, saber com quem os dados foram compartilhados e se opor, nos termos do art. 18 da LGPD. Peça pelo e-mail ' + SUPORTE + '. Você também pode reclamar à ANPD.']],
  ['6. Uso permitido', ['Não use o site para fraudar documentos, acessar dados de outras pessoas sem autorização, tentar burlar a segurança ou prejudicar o funcionamento. O acesso pode ser bloqueado nesses casos.']],
  ['7. Cobrança futura', ['Hoje o uso é gratuito. A qualquer momento, o site ou parte dele pode passar a ser pago. Se isso acontecer, você será avisado antes, com preço e condições, e poderá escolher não continuar. Nenhum valor será cobrado sem a sua concordância e não haverá cobrança pelo uso anterior.']],
  ['8. Mudanças e encerramento', ['Se estes termos mudarem de forma relevante, o site pedirá um novo aceite. Você pode parar de usar e pedir o encerramento da conta quando quiser.', 'Vale a lei brasileira.']]];
