const express = require("express");
const { importPhase1Data } = require("../controllers/importController");

const router = express.Router();

router.post("/", importPhase1Data);

module.exports = router;
