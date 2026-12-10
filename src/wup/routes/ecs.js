// ECommerceSOAP

const router = require('express').Router();
const fs = require('fs-extra');
const ecsFs = require('node:fs');
const xmlbuilder = require('xmlbuilder');
const logger = require('../../logger');

// The console says where it is (ecs:Region EUR, ecs:Country IE); answer with that, and fall back to
// the old US/USA only when the request leaves it out or sends something that is not a code.
function reported(value, pattern, fallback) {
	return typeof value === 'string' && pattern.test(value.trim()) ? value.trim() : fallback;
}

router.post('/', (request, response) => {
	// Probes (the status check posts one byte, no SOAPAction) are not SOAP: refuse them cleanly.
	const soapAction = request.headers.soapaction;
	const { body: requestBody } = request;
	if (!soapAction || !(requestBody instanceof Map) || !requestBody.get('SOAP-ENV:Envelope')) {
		return response.status(400).send();
	}
	const action = soapAction.split('/').pop();
	const body = requestBody.get('SOAP-ENV:Envelope').get('SOAP-ENV:Body');

	console.log(body);
	console.log('[WUP - ECS]', action);

	response.set('Content-Type', 'text/xml');

	let actionResponse;
	let data;

	switch (action) {
		case 'GetAccountStatus':
			data = body.get('ecs:GetAccountStatus');

			actionResponse = {
				'soapenv:Envelope': {
					'@xmlns:soapenv': 'http://schemas.xmlsoap.org/soap/envelope/',
					'@xmlns:xsd': 'http://www.w3.org/2001/XMLSchema',
					'@xmlns:xsi': 'http://www.w3.org/2001/XMLSchema-instance',
			
					'soapenv:Body': {
						GetAccountStatusResponse: {
							'@xmlns': 'urn:ecs.wsapi.broadon.com',

							Version: '2.0',
							DeviceId: data.get('ecs:DeviceId'),
							MessageId: `EC-${data.get('ecs:DeviceId')}-3038380129`,
							TimeStamp: Date.now(),
							ErrorCode: '0',
							ServiceStandbyMode: 'false',
							AccountId: data.get('ecs:AccountId'),
							AccountStatus: 'R', // R = registered, U = unregistered (?)
							Balance: {
								Amount: '999',
								Currency: 'USD'
							},
							EulaVersion: '0',
							Country: reported(data.get('ecs:Country'), /^[A-Z]{2}$/, 'US'),
							Region: reported(data.get('ecs:Region'), /^[A-Z]{3}$/, 'USA'),
							AccountAttributes: {
								Name: 'LOYALTY_LOGIN_NAME',
								Value: ''
							},
							TIV: [],
							ServiceURLs: [
								{
									Name: 'ContentPrefixURL',
									URI: 'http://ccs.cdn.wup.shop.nintendo.net/ccs/download'
								},
								{
									Name: 'UncachedContentPrefixURL',
									URI: 'https://ccs.wup.shop.nintendo.net/ccs/download'
								},
								{
									Name: 'SystemContentPrefixURL',
									URI: 'http://nus.cdn.wup.shop.nintendo.net/ccs/download'
								},
								{
									Name: 'SystemUncachedContentPrefixURL',
									URI: 'https://ccs.wup.shop.nintendo.net/ccs/download'
								},
								{
									Name: 'EcsURL',
									URI: 'https://ecs.wup.shop.nintendo.net/ecs/services/ECommerceSOAP'
								},
								{
									Name: 'IasURL',
									URI: 'https://ias.wup.shop.nintendo.net/ias/services/IdentityAuthenticationSOAP'
								},
								{
									Name: 'CasURL',
									URI: 'https://cas.wup.shop.nintendo.net/cas/services/CatalogingSOAP'
								},
								{
									Name: 'NusURL',
									URI: 'https://nus.wup.shop.nintendo.net/nus/services/NetUpdateSOAP'
								}
							],
							IVSSyncFlag: 'false',
							CountryAttribits: 12
						}
					}
				}
			};
			break;

		case 'AccountGetETickets':
			data = body.get('ecs:AccountGetETickets');
			const ticketId = data.get('ecs:TicketId')[0]; // THERE CAN BE MULTIPLE TICKET IDS. NEED TO SUPPORT LOOPING OVER THEM ALL

			let ticket;
			// TODO: Make this a database or something
			switch (ticketId) {
				case '1633213454495676':
					ticket = fs.readFileSync(__dirname + '/../../../titles/wup/title/0005000010102172/title.tik').toString('base64');
					break;
				case '1504125632659492':
					ticket = fs.readFileSync(__dirname + '/../../../titles/wup/title/00050000101999ff/title.tik').toString('base64');
					break;
				default:
					break;
			}

			actionResponse = {
				'soapenv:Envelope': {
					'@xmlns:soapenv': 'http://schemas.xmlsoap.org/soap/envelope/',
					'@xmlns:xsd': 'http://www.w3.org/2001/XMLSchema',
					'@xmlns:xsi': 'http://www.w3.org/2001/XMLSchema-instance',
			
					'soapenv:Body': {
						AccountGetETicketsResponse: {
							'@xmlns': 'urn:ecs.wsapi.broadon.com',

							Version: '2.0',
							DeviceId: data.get('ecs:DeviceId'),
							MessageId: `EC-${data.get('ecs:DeviceId')}-3038380129`,
							TimeStamp: Date.now(),
							ErrorCode: '0',
							ServiceStandbyMode: 'false',
							ETickets: [ ticket ],
							Certs: (() => { try { const f = process.env.SOAP_ECS_CERTS_FILE || '/app/src/titles/ecs-certs.json'; return ecsFs.existsSync(f) ? JSON.parse(ecsFs.readFileSync(f, 'utf8')) : []; } catch { return []; } })()
						}
					}
				}
			};
			break;
	
		default:
			logger.warn('[WUP - ECS] Unhandled SOAP action ' + action);
			break;
	}

	if (actionResponse) {
		response.send(xmlbuilder.create(actionResponse).end());
	} else {
		response.status(404).send();
	}
});

module.exports = router;