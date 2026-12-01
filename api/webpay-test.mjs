import {startWebpayTest} from '../server/webpay-test-handler.mjs';
export default {fetch:request=>startWebpayTest(request)};
