document.addEventListener('DOMContentLoaded',function(){
const isSubdir=document.querySelector('link[href*="../styles.css"]')!==null;
const base=isSubdir?'../':'./';
const routes={
home:base,
services:`${base}services`,
industries:`${base}industries/`,
pricing:`${base}pricing`,
about:`${base}about`,
caseStudies:`${base}case-studies`,
blog:`${base}blog/`,
contact:`${base}contact`,
pay:`${base}pay`
};
const footerHTML=`<footer>
<div class="container">
<div class="footer-grid">
<div class="footer-brand">
<a href="${routes.home}" class="footer-brand-link"><img src="${base}img/official-logo.png?v=2" alt="AIssisted Consulting" class="footer-brand-logo" style="max-width:180px;height:auto"></a>
<p>AI agents and software for small businesses in Ocala, FL. Local. Trusted. AI.</p>
</div>
<div class="footer-col">
<h4>Company</h4>
<a href="${routes.services}">Services</a>
<a href="${routes.industries}">Industries</a>
<a href="${base}book/">Book a call</a>
<a href="${routes.about}">About</a>
<a href="${base}small-business-ai-help/">Small business AI help</a>
</div>
<div class="footer-col">
<h4>Resources</h4>
<a href="${routes.contact}">Contact</a>
<a href="mailto:pj@aissistedconsulting.com">pj@aissistedconsulting.com</a>
<a href="${routes.contact}">Schedule a Consultation</a>
<a href="https://www.google.com/maps?cid=12243458091944376108" rel="noopener">Google Business Profile</a>
<a href="https://www.facebook.com/profile.php?id=61588316703613" rel="noopener">Facebook Page</a>
<a href="https://www.linkedin.com/company/aissisted-consulting/" rel="noopener">LinkedIn</a>
</div>
</div>
<div class="footer-bottom">
© 2026 AIssisted Consulting LLC. All rights reserved. Insured: general and professional liability (E&amp;O), including cyber. Certificate of insurance on request.
</div>
</div>
</footer>`;
const footerContainer=document.getElementById('footer-container');
if(footerContainer){footerContainer.innerHTML=footerHTML;}
});
